"""Generate shell completions for UMP.

    ump completions bash > ump-completion.bash
    ump completions powershell > UmpCompletion.ps1
"""
from __future__ import annotations

from ump.common import die

GROUPS = "scan fal comfy sprixen voidless sprite render3d video win backup publish kb mod config doctor completions local fastfile iwi weapon"
SUBCOMMANDS = {
    "scan": "--list --json", "fal": "sprite image edit rmbg pixelate upscale texture pbr model3d rig sfx music voice video run search schema price key",
    "comfy": "status image run", "sprixen": "sprite animate tile projects credits key", "voidless": "sprite rotate animate presets asset fetch credits key",
    "sprite": "cutout fit pixelate palette sheet slice frames team-mask seamless preview", "render3d": "aoe2 iso8 trueiso topdown side turntable",
    "video": "contact compile mux beats first-frame probe", "win": "shot record drive ps kill launch reg setup",
    "backup": "create list diff restore", "publish": "check", "kb": "search show new check index sync pr", "mod": "templates new",
    "config": "list get set unset path", "doctor": "--json --strict", "completions": "bash powershell",
    "local": "doctor models model load unload chat qa digest delegate bench tune ledger", "fastfile": "list dump",
    "iwi": "png2iwi iwi2png", "weapon": "get set clone diff",
}


def bash_completion() -> str:
    lines = ["# Universal Modder Plus bash completion", "_ump_complete() {", '  local cur prev',
             '  cur="${COMP_WORDS[COMP_CWORD]}"', '  prev="${COMP_WORDS[COMP_CWORD-1]}"',
             '  if (( COMP_CWORD == 1)); then', f'    COMPREPLY=( $(compgen -W "{GROUPS}" -- "$cur") )',
             '    return', '  fi', '  local group="${COMP_WORDS[1]}"', '  case "$group" in']
    for group, words in SUBCOMMANDS.items():
        lines.append(f'    {group}) COMPREPLY=( $(compgen -W "{words}" -- "$cur") ) ;;')
    lines.extend(['    *) COMPREPLY=() ;;', '  esac', '}', 'complete -F _ump_complete ump', ''])
    return "\n".join(lines)


def powershell_completion() -> str:
    groups = GROUPS.split()
    lines = [
        "# Universal Modder Plus PowerShell completion",
        "Register-ArgumentCompleter -Native -CommandName ump -ScriptBlock {",
        "    param($wordToComplete, $commandAst, $cursorPosition)",
        "    $parts = @($commandAst.ToString() -split '\\s+')",
        "    $groups = @(" + ", ".join("'" + group + "'" for group in groups) + ")",
        "    $subs = @{",
    ]
    for group, words in SUBCOMMANDS.items():
        values = ", ".join("'" + word + "'" for word in words.split())
        lines.append(f"        '{group}' = @({values})")
    lines.extend([
        "    }",
        "    if ($parts.Count -le 2) {",
        "        $groups | Where-Object { $_ -like \"$wordToComplete*\" } | ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_) }",
        "    } elseif ($subs.ContainsKey($parts[1])) {",
        "        $subs[$parts[1]] | Where-Object { $_ -like \"$wordToComplete*\" } | ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_) }",
        "    }",
        "}",
        "",
    ])
    return "\n".join(lines)


def main_completions(args):
    if args.shell == "bash":
        print(bash_completion())
    elif args.shell == "powershell":
        print(powershell_completion())
    else:
        die(f"unsupported shell: {args.shell}")


def register(sub):
    import argparse
    p = sub.add_parser("completions", help="generate shell completions", description=__doc__,
                       formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("shell", choices=("bash", "powershell"))
    p.set_defaults(func=main_completions)
