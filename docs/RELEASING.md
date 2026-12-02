# Releasing a mod

A release gives a mod a version number, notes that say what is in it, and a tag, and it is the only way a change reaches the machines that already have the mod. Do not edit a version by hand: `scripts/release.sh` is what keeps the version, the commit, the tag and `main` in step.

## Why a release is needed

A mod's version lives in one place, its `.claude-plugin/plugin.json`. The marketplace entry carries none: Claude Code's docs say not to set it in both places, and `plugin.json` wins when both are set. Once a version is set, `claude plugin update` moves a user only when that string changes, so commits pushed under the same version do not reach anyone. Ordinary work therefore never touches the version; a release does.

## Branches

- Work goes on a feature branch and reaches `main` through a pull request. `main` is the only long-lived branch.
- `main` is what the marketplace serves, and a release is cut on it.

Between a merge and the next release, `main` holds new files under the old version number. Machines that already have the mod stay as they are until the version changes, but a fresh install takes what `main` holds. So release soon after a merge that changes a mod.

## Cutting a release

On `main`, with the work merged and pulled:

1. Write the notes, `docs/releases/<mod>/<version>.md`: what the version holds, in plain words. They reach `main` like any other change, usually in the pull request that carries the work.
2. Preview with `scripts/release.sh <mod> <version> --dry-run`. It prints every check and the steps it would take, and changes nothing.
3. Release with `scripts/release.sh <mod> <version> --push`.

The script checks everything first and reports every failure at once: the mod exists, you are on `main`, the tree is clean, the version is `x.y.z` (or `x.y.z-rc.1`) and greater than the current one, the notes exist and are not empty, and the tag does not exist yet.

Then, in order: the mod's tests, the version written into `plugin.json`, `claude plugin validate`, the commit `release: <mod> <version>`, the tag `<mod>--v<version>` (made by `claude plugin tag`), and with `--push`, `main` and the tag pushed in one atomic push. The release commit is the one commit that goes to `main` without a pull request.

A step that fails before the push undoes what this run changed and stops. If only the push fails, the release stays local; run the same command with `--push` again and it only pushes. Without `--push` the release is made locally, and the last line says how to push it.

The push is refused as a whole when the remote `main` moved in the meantime: neither `main` nor the tag goes up. Then delete the local tag, drop the release commit with `git reset --keep HEAD~1`, pull, and release again.

`SCV_RELEASE_TRAILERS` adds lines to the end of the release commit message, such as a `Co-Authored-By:` line.

## The release button

`.github/workflows/cut-release.yml` runs the same command on GitHub's runner: in the Actions tab choose cut-release, then Run workflow, and give the mod and the version. The notes must already be on `main`. The job installs the Claude Code CLI, which needs no sign-in for `claude plugin test`, `validate` and `tag`, pushes the release commit and the tag as `github-actions[bot]`, and publishes the release page.

A pull request to `main` that changes that workflow file runs a rehearsal instead: the same install, the mod's tests, the validation, the script's own tests and a preview of the next patch release, with a read-only token and nothing tagged or pushed. If the button fails, the command on a machine still works.

## The release page

Pushing a `<mod>--v<version>` tag runs `.github/workflows/release.yml`, which publishes a GitHub release from the notes, and a version with a `-` (such as `1.0.0-rc.1`) as a prerelease. It runs on GitHub's runner, so `gh` is not needed on your machine. A tag pushed by the release button does not start it, so the button calls it with that tag.

If it fails, or a push did not start it, the tag and the notes are still there: run it by hand from the Actions tab (release, then Run workflow) with the tag. A page that already exists is updated from the notes rather than made twice. The first release, scv-dashboard 0.1.0, is such a case: its tag went up in the same push that added the workflow, GitHub did not start a run, and its page was published with the same command from a machine where `gh` was signed in.

## Getting a release

On each machine, run `/scv:mods` (SCV 0.70.0 or later), or from a shell:

```
claude plugin marketplace update scv-mods
claude plugin update scv-dashboard@scv-mods
```

Then run `/reload-plugins` in an open session.

## Tests

`bash scripts/tests/release.test.sh` checks the script against a throwaway marketplace and remote, with the real `git` and the real `claude plugin tag` and `claude plugin validate`.
