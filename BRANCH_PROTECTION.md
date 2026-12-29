# Branch protection for main

`main` has the following protection. Maintainers, including repository administrators, cannot bypass it.

- Require a pull request before merging.
- Require **1 approving review** from a maintainer.
- **Dismiss stale approvals** when new commits are pushed.
- Require the status checks **`check`** (CI) and **`CLAAssistant`** (CLA Assistant Lite), and require branches to be up to date.
- Require **all review conversations to be resolved**.
- Block **force pushes**.
- Block **deletion** of the branch.
- Enforce these rules for **administrators** as well.

The separate `cla-signatures` branch stores only CLA signatures and must remain writable by the CLA workflow. Do not use it for code.

Protection settings are managed under Settings > Branches on GitHub. Changing this file does not itself change those settings.
