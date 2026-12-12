---
name: vastu-stripe-podman
description: Manage Vastu Podman containers, Stripe CLI, and tunnels.
---

# Vastu App Podman & Stripe Workflow

## Podman Containers
- Frontend: `vastu_frontend` (Nginx on container port 80)
- Backend: `vastu_backend` (Express on container port 8080)
- Database: `vastu_db` (Postgres on container port 5432)

## Local Access & Networking
When Windows localhost cannot reach Podman containers directly:
1. Find internal container IPs:
   ```bash
   podman inspect vastu_frontend -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'
   podman inspect vastu_backend -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'
   ```
2. Establish SSH port forward from Windows host to Podman VM:
   ```bash
   ssh -o StrictHostKeyChecking=no -i ~/.local/share/containers/podman/machine/machine -p 51941 -L 9001:<FRONTEND_IP>:80 -L 9002:<BACKEND_IP>:8080 user@127.0.0.1 -N
   ```
3. Podman WAN NAT Masquerade rule (needed inside VM if backend cannot reach Stripe API):
   ```bash
   podman machine ssh "sudo nft add table ip nat && sudo nft 'add chain ip nat postrouting { type nat hook postrouting priority 100 ; }' && sudo nft add rule ip nat postrouting ip saddr 10.89.0.0/16 masquerade"
   ```

## Stripe Webhook Forwarding
1. Launch Stripe CLI listener:
   ```bash
   stripe listen --forward-to http://127.0.0.1:9002/v1/stripe/webhook
   ```
2. Copy the generated `whsec_...` into `.env` as `STRIPE_WEBHOOK_SECRET`.
3. Restart backend container to reload secret:
   ```bash
   podman compose up -d backend
   ```
4. Reload Nginx in frontend if backend recreated:
   ```bash
   podman exec vastu_frontend nginx -s reload
   ```
