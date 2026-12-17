---
name: code-review
description: Review code changes for defects, repository standards and specification compliance. Supports read-only and delegated review.
aliases: code-review-and-quality, review-agent
---

# Code review

For delegated, read-only, or single-reviewer work, use review-agent alone. For a standards and specification review, use code-review and apply review-agent inside each assigned review. Only delegate when authorized. Otherwise perform both checks locally. Report each finding once.

For a pre-merge quality check, use code-review-and-quality to cover correctness, readability, architecture, security and performance within the chosen review mode.

Resolve relative paths in [code-review](sources/code-review.md) from this skill directory. Original sources for the other commands are preserved below.

- [code-review-and-quality](sources/code-review-and-quality/original.md)
- [review-agent](sources/review-agent/original.md)
