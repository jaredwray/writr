#!/usr/bin/env bash
# setup-cloud-environment.sh — Aikido Safe Chain bootstrap for Codespaces, Cursor Cloud Agents,
# Claude Code on the web, and Codex cloud.
#
# Safe Chain shims the npm and Python package managers. This script installs it, then runs the
# frozen install of every tracked lockfile: pnpm-lock.yaml, uv.lock, and poetry.lock. A root
# with only requirements files gets the shims and no install.
#
# Fail closed: never install dependencies unless Safe Chain shims are on PATH.
# uv and poetry must already be installed. This script does not fetch them.
# Copied into the target repo as scripts/setup-cloud-environment.sh.

set -euo pipefail

# Safe Chain 1.5.15 breaks pnpm 12. Release 1.5.20 fixes that break.
# 1.5.30 is the newest release that is at least 7 days old.
export SAFE_CHAIN_VERSION="1.5.30"
SAFE_CHAIN_INSTALLER_SHA256="c2e65ef2ae0d51cd120866297089dde88a148a0e8a4816a111c43bd60ab8293d"
SAFE_CHAIN_INSTALLER_URL="https://github.com/AikidoSec/safe-chain/releases/download/${SAFE_CHAIN_VERSION}/install-safe-chain.sh"
SAFE_CHAIN_SHIMS="${HOME}/.safe-chain/shims"
SAFE_CHAIN_BIN="${HOME}/.safe-chain/bin"
lockfiles=()

persist_shim_path() {
  local rc="$1"
  local line="export PATH=\"${SAFE_CHAIN_SHIMS}:${SAFE_CHAIN_BIN}:\$PATH\""
  if [[ -f "$rc" ]] && grep -Fqx -- "$line" "$rc"; then
    return 0
  fi
  mkdir -p "$(dirname "$rc")"
  printf '\n# Aikido Safe Chain shims\n%s\n' "$line" >> "$rc"
}

# Collapse duplicate slashes and . / .. segments. The result is absolute.
normalize_dir() {
  local path="$1" part rest out
  if [[ "$path" != /* ]]; then
    path="${PWD}/${path}"
  fi
  while [[ "$path" == */ && ${#path} -gt 1 ]]; do
    path="${path%/}"
  done
  out=""
  rest="$path"
  while [[ -n "$rest" ]]; do
    part="${rest%%/*}"
    if [[ "$rest" == */* ]]; then
      rest="${rest#*/}"
    else
      rest=""
    fi
    [[ -z "$part" || "$part" == "." ]] && continue
    if [[ "$part" == ".." ]]; then
      out="${out%/*}"
      continue
    fi
    out="${out}/${part}"
  done
  if [[ -z "$out" ]]; then
    printf '/\n'
  else
    printf '%s\n' "$out"
  fi
}

# True when the first directory is the second one or is physically below it.
# Each .. is resolved by the kernel, so a path below a symlink to the directory,
# or below a symlinked home, still reaches it.
physically_within() {
  local up="$1"
  local dir="$2"
  while [[ -d "$up" ]]; do
    [[ "$up" -ef "$dir" ]] && return 0
    [[ "$up" -ef "${up}/.." ]] && return 1
    up="${up}/.."
  done
  return 1
}

# True when a PATH entry is the shim directory, a path under it, or either one
# reached through a trailing slash, a dot segment, a symlink, or a relative entry.
path_entry_is_shim() {
  local entry="$1"
  local dir="$2"
  local resolved dir_norm
  if [[ -z "$entry" || "$entry" == "." ]]; then
    entry="$PWD"
  elif [[ "$entry" != /* ]]; then
    entry="${PWD}/${entry}"
  fi
  resolved=$(normalize_dir "$entry")
  dir_norm=$(normalize_dir "$dir")
  [[ "$resolved" == "$dir_norm" || "$resolved" == "$dir_norm"/* ]] && return 0
  physically_within "$entry" "$dir"
}

# True when the resolved command lives in the shim directory or under it.
found_in_shims() {
  local found="$1"
  local shims="$2"
  local parent norm_found norm_shims
  norm_found=$(normalize_dir "$found")
  norm_shims=$(normalize_dir "$shims")
  [[ "$norm_found" == "$norm_shims" || "$norm_found" == "$norm_shims"/* ]] && return 0
  # The directory that holds the command. A path that climbs out with .. is not inside
  # the shim directory. /name is in the root directory, and a bare name is in this one.
  parent="${found%/*}"
  if [[ "$parent" == "$found" ]]; then
    parent="."
  elif [[ -z "$parent" ]]; then
    parent="/"
  fi
  physically_within "$parent" "$shims" && return 0
  parent=$(normalize_dir "$parent")
  if [[ -d "$parent" && -d "$shims" && "$parent" -ef "$shims" ]]; then
    return 0
  fi
  return 1
}

# Drop PATH entries that are the shim directory. An empty result is a failure: an empty
# PATH makes command lookup search the current directory.
# Split on IFS=: so a suffix, a glob character, or a missing trailing colon cannot edit another entry.
path_without_shims() {
  local dir="$1"
  local path="$2"
  local entry last sentinel
  local -a entries=() kept=()
  local IFS=:
  [[ -n "$path" ]] || return 1
  # A trailing sentinel keeps a final empty field. read -ra otherwise drops it.
  sentinel=$'\x1f'
  read -ra entries <<< "${path}${sentinel}"
  last="${entries[${#entries[@]}-1]}"
  entries[${#entries[@]}-1]="${last%"$sentinel"}"
  for entry in "${entries[@]}"; do
    path_entry_is_shim "$entry" "$dir" && continue
    kept+=("$entry")
  done
  # ${kept[*]} on an empty array aborts under set -u on bash before 4.4.
  [[ ${#kept[@]} -gt 0 ]] || return 1
  printf '%s\n' "${kept[*]}"
}

# Print the path of name on PATH outside the shim directory.
# Fail when it is missing, a function, a builtin, or inside the shim directory.
command_outside_shims() {
  local shims="$1"
  local name="$2"
  local filtered found
  filtered=$(path_without_shims "$shims" "$PATH") || return 1
  found=$(
    hash -r
    PATH="$filtered" type -P -- "$name"
  ) || return 1
  if found_in_shims "$found" "$shims"; then
    return 1
  fi
  printf '%s\n' "$found"
}

# True when the tool is on PATH outside the Safe Chain shims.
real_tool() {
  command_outside_shims "$SAFE_CHAIN_SHIMS" "$1" >/dev/null
}

# True when the pnpm that would run is the Corepack shim in ~/.safe-chain/bin.
# A previous run leaves that file on PATH. It is not a preinstalled pnpm, and Corepack
# still selects a default release wherever no hashed pin applies.
pnpm_is_corepack_shim() {
  local found
  found=$(command_outside_shims "$SAFE_CHAIN_SHIMS" pnpm) || return 1
  # Match the file, not the spelling. A symlink, an extra slash, or a dot
  # segment still points at the Corepack shim.
  [[ -e "${SAFE_CHAIN_BIN}/pnpm" && "$found" -ef "${SAFE_CHAIN_BIN}/pnpm" ]]
}

# Interpreter stub: run Python, but refuse a package manager invoked as a module.
# Short options are read one character at a time, the way CPython reads them.
render_python_stub() {
  local cmd="$1"
  local shims_q cmd_q
  shims_q=$(printf '%q' "$SAFE_CHAIN_SHIMS")
  cmd_q=$(printf '%q' "$cmd")
  cat <<EOF
#!/usr/bin/env bash
set -euo pipefail
shims=${shims_q}
$(declare -f normalize_dir physically_within path_entry_is_shim path_without_shims found_in_shims command_outside_shims)
blocked() {
  echo "error: Safe Chain is not set up, so ${cmd} -m \$1 is blocked; run bash ./scripts/setup-cloud-environment.sh" >&2
  exit 1
}
module_blocked() {
  case "\${1%%.*}" in
    pip|pip3|pipx|uv|poetry|pdm) blocked "\$1" ;;
  esac
}
# Set the options of a standard-library module that runs the module or script named in
# its own arguments. Fail for any other module.
#   launcher_flags   short options that take no value
#   launcher_values  short options that take a value
#   launcher_long    long options, with = after each one that takes a value
#   launcher_module_short, launcher_module_long  the option that makes the target a module
#   launcher_command  the subcommand that comes before the options
#   launcher_module_anywhere  set when any argument after the module option can be the module
launcher_options() {
  launcher_command=""
  launcher_module_short="m"
  launcher_module_long=""
  launcher_module_anywhere=""
  case "\$1" in
    cProfile|profile|profiling.tracing|profiling.tracing.__main__|profiling.tracing.__init__)
      launcher_flags="hm"
      launcher_values="os"
      launcher_long="help outfile= sort="
      ;;
    pdb)
      # Python 3.13 reads -m anywhere on the command line, with the module attached or
      # separate, and the last one wins. pdb also restarts a finished target, and a
      # restarted runpy runs its next argument.
      launcher_module_anywhere=1
      launcher_flags="hm"
      launcher_values="c"
      launcher_long="help command="
      ;;
    trace)
      # -m is --missing. Only --module makes the target a module.
      launcher_module_short=""
      launcher_module_long="module"
      launcher_flags="hctlTrRmsg"
      launcher_values="fC"
      launcher_long="help version count trace listfuncs trackcalls report no-report missing summary timing module file= coverdir= ignore-module= ignore-dir="
      ;;
    profiling.sampling|profiling.sampling.__main__|profiling.sampling.cli)
      launcher_command="run"
      launcher_module_long="module"
      launcher_flags="hma"
      launcher_values="rdol"
      launcher_long="help module live sampling-rate= duration= all-threads realtime-stats native no-gc opcodes async-aware subprocesses blocking mode= async-mode= pstats collapsed flamegraph gecko heatmap diff-flamegraph= jsonl binary compression= output= browser sort= limit= no-summary"
      ;;
    *)
      return 1
      ;;
  esac
}
args=("\$@")
i=0
n=\${#args[@]}
while (( i < n )); do
  arg="\${args[i]}"
  if [[ "\$arg" == "-" || "\$arg" == "--" || "\$arg" != -* ]]; then
    break
  fi
  if [[ "\$arg" == --* ]]; then
    if [[ "\$arg" == "--check-hash-based-pycs" ]]; then
      i=\$((i + 2))
      continue
    fi
    i=\$((i + 1))
    continue
  fi
  cluster="\${arg:1}"
  j=0
  clen=\${#cluster}
  stop=0
  while (( j < clen )); do
    c="\${cluster:j:1}"
    case "\$c" in
      c)
        stop=1
        break
        ;;
      m)
        if (( j + 1 < clen )); then
          module="\${cluster:j+1}"
          next_i=\$((i + 1))
        else
          module="\${args[i+1]:-}"
          next_i=\$((i + 2))
        fi
        # python -m runpy pip, python -m cProfile -m pip, python -m pdb -m pip, and
        # python -m trace --module pip all run pip. Walk each launcher to the module it
        # runs, reading its options the way its own parser does.
        while true; do
          case "\$module" in
            runpy|runpy.*)
              if (( next_i >= n )); then
                module=""
                break
              fi
              module="\${args[next_i]}"
              next_i=\$((next_i + 1))
              continue
              ;;
          esac
          launcher_options "\$module" || break
          if [[ -n "\$launcher_command" ]]; then
            [[ "\${args[next_i]:-}" == "\$launcher_command" ]] || break
            next_i=\$((next_i + 1))
          fi
          first_i=\$next_i
          runs_module=0
          parsed=1
          while (( parsed && next_i < n )); do
            launcher_arg="\${args[next_i]}"
            case "\$launcher_arg" in
              --)
                next_i=\$((next_i + 1))
                break
                ;;
              --*)
                # A long option matches by its full name or by a prefix only it has.
                name="\${launcher_arg#--}"
                name="\${name%%=*}"
                match=""
                matches=0
                for long in \$launcher_long; do
                  if [[ "\${long%=}" == "\$name" ]]; then
                    match="\$long"
                    matches=1
                    break
                  fi
                  if [[ "\${long%=}" == "\$name"* ]]; then
                    match="\$long"
                    matches=\$((matches + 1))
                  fi
                done
                if (( matches != 1 )); then
                  parsed=0
                elif [[ "\$match" == *= && "\$launcher_arg" != *=* ]]; then
                  next_i=\$((next_i + 2))
                else
                  [[ "\$match" != "\$launcher_module_long" ]] || runs_module=1
                  next_i=\$((next_i + 1))
                fi
                ;;
              -?*)
                k=1
                while (( k < \${#launcher_arg} )); do
                  opt="\${launcher_arg:k:1}"
                  k=\$((k + 1))
                  if [[ "\$launcher_values" == *"\$opt"* ]]; then
                    # The value is the rest of this argument, or else the next argument.
                    (( k < \${#launcher_arg} )) || next_i=\$((next_i + 1))
                    break
                  elif [[ "\$launcher_flags" == *"\$opt"* ]]; then
                    [[ "\$opt" != "\$launcher_module_short" ]] || runs_module=1
                  else
                    parsed=0
                    break
                  fi
                done
                next_i=\$((next_i + 1))
                ;;
              *)
                break
                ;;
            esac
          done
          (( runs_module )) || break
          if [[ -n "\$launcher_module_anywhere" ]]; then
            while (( first_i < n )); do
              launcher_arg="\${args[first_i]#-m}"
              module_blocked "\${launcher_arg#=}"
              first_i=\$((first_i + 1))
            done
            break
          fi
          # An option the launcher does not have makes it exit before it runs anything.
          (( parsed && next_i < n )) || break
          module="\${args[next_i]}"
          next_i=\$((next_i + 1))
        done
        if [[ -n "\$module" ]]; then
          module_blocked "\$module"
        fi
        stop=1
        break
        ;;
      W|X)
        if (( j + 1 >= clen )); then
          i=\$((i + 1))
        fi
        break
        ;;
      *)
        j=\$((j + 1))
        ;;
    esac
  done
  if (( stop )); then
    break
  fi
  i=\$((i + 1))
done
real=\$(command_outside_shims "\$shims" ${cmd_q}) || {
  echo "error: could not find ${cmd} outside the Safe Chain shims" >&2
  exit 1
}
exec "\$real" "\$@"
EOF
}

# Claude Code starts each Bash command from a shell snapshot taken at launch, not the rc files,
# and runs CLAUDE_ENV_FILE before every command instead. A failed SessionStart hook does not stop
# the session, so the shims go on its PATH before anything here can fail, holding stubs that
# refuse to run until Safe Chain's setup-ci replaces them.
seed_blocking_shims() {
  local cmd
  mkdir -p "$SAFE_CHAIN_SHIMS"
  for cmd in npm npx pnpm pnpx pip pip3 pipx uv uvx poetry pdm; do
    if [[ ! -e "${SAFE_CHAIN_SHIMS}/${cmd}" ]]; then
      printf '#!/bin/sh\necho "error: Safe Chain is not set up, so %s is blocked; run bash ./scripts/setup-cloud-environment.sh" >&2\nexit 1\n' \
        "$cmd" > "${SAFE_CHAIN_SHIMS}/${cmd}"
      chmod +x "${SAFE_CHAIN_SHIMS}/${cmd}"
    fi
  done
  # python -m pip never reaches the pip stub. python and python3 run Python and refuse a
  # package manager named as a module.
  for cmd in python python3; do
    if [[ ! -e "${SAFE_CHAIN_SHIMS}/${cmd}" ]]; then
      render_python_stub "$cmd" > "${SAFE_CHAIN_SHIMS}/${cmd}"
      chmod +x "${SAFE_CHAIN_SHIMS}/${cmd}"
    fi
  done
}

# Tracked files with these names at any depth; outside a git checkout, the current directory only.
find_files() {
  local name file
  if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    for name in "$@"; do
      git ls-files -- ":(glob)**/${name}"
    done
  else
    for name in "$@"; do
      for file in $name; do
        if [[ -e "$file" ]]; then
          printf '%s\n' "$file"
        fi
      done
    done
  fi
}

collect_lockfiles() {
  local lockfile
  lockfiles=()
  while IFS= read -r lockfile; do
    [[ -n "$lockfile" ]] || continue
    lockfiles+=("$lockfile")
  done < <(find_files pnpm-lock.yaml uv.lock poetry.lock)
}

# Print one lockfile with this name. Prefer the repo root. Otherwise print the first nested match.
first_lock() {
  local name="$1"
  local lockfile root="" nested=""
  for lockfile in ${lockfiles[@]+"${lockfiles[@]}"}; do
    [[ "${lockfile##*/}" == "$name" ]] || continue
    if [[ "$lockfile" != */* ]]; then
      root="$lockfile"
      break
    fi
    if [[ -z "$nested" ]]; then
      nested="$lockfile"
    fi
  done
  if [[ -n "$root" ]]; then
    printf '%s\n' "$root"
    return 0
  fi
  if [[ -n "$nested" ]]; then
    printf '%s\n' "$nested"
    return 0
  fi
  return 1
}

# Print the top-level packageManager when it is pnpm@<semver>+sha512.<128 hex>.
# Exit 1 when that field is absent or empty, or when Corepack does not read this file:
# the caller keeps walking ancestors.
# Exit 2 when the file is not JSON, or the field is set and is not that pin.
# Corepack stops at the first packageManager field, so a nearer unhashed pnpm,
# a Yarn value, or a URL locator must not inherit an ancestor pin.
pnpm_package_manager_spec() {
  local manifest="$1"
  local status=0
  [[ -f "$manifest" ]] || return 1
  command -v node >/dev/null 2>&1 || return 1
  node --eval '
    const fs = require("fs");
    const path = require("path");
    let dir;
    try { dir = fs.realpathSync(path.dirname(path.resolve(process.argv[1]))); }
    catch { process.exit(2); }
    // Corepack skips the package.json of an installed package: node_modules/<name>
    // and node_modules/@<scope>/<name>. A pin there does not select pnpm.
    if (/[\\/]node_modules[\\/](@[^\\/]*[\\/])?([^@\\/][^\\/]*)$/.test(dir)) process.exit(1);
    let data;
    try { data = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); }
    catch { process.exit(2); }
    if (!data || typeof data !== "object" || Array.isArray(data)) process.exit(2);
    const value = data.packageManager;
    if (!value) process.exit(1);
    if (typeof value !== "string") process.exit(2);
    if (!/^pnpm@\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\+sha512\.[0-9a-f]{128}$/.test(value)) process.exit(2);
    process.stdout.write(value);
  ' -- "$manifest" || status=$?
  return "$status"
}

# True only when every pnpm lockfile directory, or an ancestor of it, has a hashed pnpm pin.
# One sibling pin does not authorize Corepack for the others. Corepack would use its default.
pnpm_package_manager_declared() {
  local lockfile saw=""
  for lockfile in ${lockfiles[@]+"${lockfiles[@]}"}; do
    [[ "${lockfile##*/}" == pnpm-lock.yaml ]] || continue
    saw=1
    package_manager_applies "$(dirname "$lockfile")" || return 1
  done
  [[ -n "$saw" ]]
}

# True when dir, or an ancestor up to the repo root, has a hashed pnpm pin.
# Corepack walks that same path. A pin only in some other directory does not apply.
package_manager_applies() {
  local dir="${1:-.}"
  local manifest status
  while true; do
    if [[ "$dir" == "." || -z "$dir" ]]; then
      manifest="package.json"
      dir="."
    else
      manifest="${dir}/package.json"
    fi
    if [[ -f "$manifest" ]]; then
      status=0
      pnpm_package_manager_spec "$manifest" >/dev/null || status=$?
      if [[ "$status" -eq 0 ]]; then
        return 0
      fi
      # This file is the one Corepack would use, and it is not a hashed pnpm pin.
      if [[ "$status" -eq 2 ]]; then
        return 1
      fi
    fi
    if [[ "$dir" == "." ]]; then
      return 1
    fi
    if [[ "$dir" == */* ]]; then
      dir="${dir%/*}"
    else
      dir="."
    fi
  done
}

# Corepack reads packageManager unless COREPACK_ENABLE_PROJECT_SPEC is 0. With 0 it runs
# its default pnpm in every directory, so no pin applies.
require_corepack_project_spec() {
  if [[ "${COREPACK_ENABLE_PROJECT_SPEC:-}" == 0 ]]; then
    echo "error: COREPACK_ENABLE_PROJECT_SPEC=0 makes Corepack ignore packageManager; refusing to run Corepack's default pnpm" >&2
    exit 1
  fi
}

main() {
  local git_root requirements lockfile dir tool corepack_pnpm=""

  if [[ -n "${CLAUDE_ENV_FILE:-}" ]]; then
    seed_blocking_shims
    persist_shim_path "$CLAUDE_ENV_FILE"
  fi

  if git_root=$(git rev-parse --show-toplevel 2>/dev/null); then
    cd "$git_root"
  fi

  collect_lockfiles
  requirements=$(find_files 'requirements*.txt' 'requirements*.in')

  if [[ ${#lockfiles[@]} -eq 0 && -z "$requirements" ]]; then
    echo "error: no pnpm-lock.yaml, uv.lock, poetry.lock, or requirements file found; refusing to install without a frozen lockfile" >&2
    exit 1
  fi

  # Do not pipx-install uv or poetry. A pin would still leave their dependencies unpinned.
  # Refuse before Corepack writes a pnpm into ~/.safe-chain/bin, before the installer
  # download, and before PATH is written into shell rc files.
  for tool in uv poetry; do
    if ! lockfile=$(first_lock "${tool}.lock"); then
      continue
    fi
    if ! real_tool "$tool"; then
      echo "error: ${tool} is required on PATH to install from ${lockfile}" >&2
      exit 1
    fi
  done

  if first_lock pnpm-lock.yaml >/dev/null; then
    # A pnpm already in ~/.safe-chain/bin is the one that runs after PATH is
    # prepended, even when another pnpm is earlier on PATH right now.
    if [[ -f "${SAFE_CHAIN_BIN}/pnpm" && -x "${SAFE_CHAIN_BIN}/pnpm" ]]; then
      corepack_pnpm=1
      case ":${PATH}:" in
        *":${SAFE_CHAIN_BIN}:"*) ;;
        *) export PATH="${SAFE_CHAIN_BIN}:${PATH}" ;;
      esac
    elif pnpm_is_corepack_shim; then
      corepack_pnpm=1
    elif ! real_tool pnpm \
      && command -v corepack >/dev/null \
      && pnpm_package_manager_declared; then
      require_corepack_project_spec
      mkdir -p "$SAFE_CHAIN_BIN"
      corepack enable --install-directory "$SAFE_CHAIN_BIN" pnpm
      export PATH="${SAFE_CHAIN_BIN}:${PATH}"
      corepack_pnpm=1
    fi

    if ! real_tool pnpm; then
      echo "error: pnpm is required on PATH before Safe Chain can wrap it" >&2
      exit 1
    fi

    # Corepack's shim uses a default release when the working directory and its
    # ancestors declare no packageManager. Do not run that default.
    if [[ -n "$corepack_pnpm" ]]; then
      require_corepack_project_spec
      for lockfile in ${lockfiles[@]+"${lockfiles[@]}"}; do
        [[ "${lockfile##*/}" == pnpm-lock.yaml ]] || continue
        if ! package_manager_applies "$(dirname "$lockfile")"; then
          echo "error: ${lockfile} has no packageManager in its directory or an ancestor; refusing to run Corepack's default pnpm" >&2
          exit 1
        fi
      done
    fi
  fi

  installer=$(mktemp)
  trap 'rm -f "$installer"' EXIT

  curl -fsSL "$SAFE_CHAIN_INSTALLER_URL" -o "$installer"
  echo "${SAFE_CHAIN_INSTALLER_SHA256}  ${installer}" | sha256sum -c -

  # NVM auto-selects from the current directory when sourced. Run outside the
  # repository so .nvmrc cannot break the installer's optional legacy scan.
  (
    cd /
    sh "$installer" --ci
  )

  export PATH="${SAFE_CHAIN_SHIMS}:${SAFE_CHAIN_BIN}:${PATH}"

  persist_shim_path "${HOME}/.profile"
  persist_shim_path "${HOME}/.bashrc"
  persist_shim_path "${HOME}/.zshrc"

  if [[ -n "${GITHUB_PATH:-}" ]]; then
    printf '%s\n' "$SAFE_CHAIN_SHIMS" >> "$GITHUB_PATH"
    printf '%s\n' "$SAFE_CHAIN_BIN" >> "$GITHUB_PATH"
  fi

  if [[ ${#lockfiles[@]} -eq 0 ]]; then
    pip safe-chain-verify
  fi

  for lockfile in ${lockfiles[@]+"${lockfiles[@]}"}; do
    dir=$(dirname "$lockfile")
    case "${lockfile##*/}" in
      pnpm-lock.yaml)
        # Run in the lockfile directory so Corepack reads the pin that applies there.
        (
          cd "$dir"
          pnpm safe-chain-verify
          pnpm install --frozen-lockfile
        )
        ;;
      uv.lock)
        uv safe-chain-verify
        (cd "$dir" && uv sync --locked)
        ;;
      poetry.lock)
        poetry safe-chain-verify
        (cd "$dir" && poetry sync)
        ;;
    esac
  done
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
