---
name: remote-device-orchestrator
description: Use when managing code on a remote device via SSH.
---

# Remote Device Orchestrator

This skill defines how Hermes interacts with a remote machine or secondary device via SSH. You are running on the local host but executing all tasks over the network.

## Rules for Remote Execution

1. **Target:** Note the remote user and IP (e.g., `nirjhar@10.187.61.166` or `192.168.1.102`). Ensure SSH keys bypass the password.
2. **Tools:** You CANNOT use local `read_file`, `write_file`, or `patch` tools on remote files. You MUST use the `terminal` tool wrapping SSH/SCP for everything.
3. **Read Remote Files:** 
   `terminal(command='ssh user@IP "cat /absolute/path"')`
4. **Write Remote Files:**
   Pipe a heredoc over SSH inside the terminal tool:
   ```bash
   ssh user@IP "cat << 'EOF' > /absolute/path
   [CONTENT]
   EOF"
   ```
5. **Run Commands / Tests:**
   `terminal(command='ssh user@IP "cd /path && run_command"')`
6. **Editing Remote Files:**
   Read the file entirely via SSH `cat`, formulate the new content, and write it back entirely via SSH `cat << EOF > file`.
7. **Copying Local Files:**
   `terminal(command='scp local_path user@IP:remote_path')`

## Core Loop
1. SSH to find paths and run checks.
2. Read files with SSH `cat`.
3. Overwrite files with SSH `EOF` stream.
4. Run building/testing remotely.