---
name: wizard
description: Generate an interactive bash wizard that walks a human through steps only they can perform. Use when provisioning infrastructure, setting up credentials or CI secrets, walking an unfamiliar third-party dashboard, or running a one-off migration or cutover. Don't invoke this for steps the agent can perform itself.
aliases: setup-wizard-generator
---

# Wizard

Use wizard for the setup flow. Check setup-wizard-generator for additional safeguards and the Hermes-specific procedure. When details differ, use the instructions for the target environment and produce one script.

Resolve relative paths in [wizard](sources/wizard.md) from this skill directory. Original sources for the other commands are preserved below.

- [setup-wizard-generator](sources/setup-wizard-generator/original.md)
