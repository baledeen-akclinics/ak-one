#!/usr/bin/env bash
# Pre-flight check for a Dell PowerEdge T40 (or similar) before installing AK Dialer Pro.
echo "== CPU";   lscpu | grep -E "Model name|^CPU\(s\)|Thread|MHz" | sed 's/^/   /'
echo "== Memory"; free -g | sed 's/^/   /'
echo "== Disks";  lsblk -d -o NAME,SIZE,ROTA,MODEL | sed 's/^/   /'
echo "== RAID";   cat /proc/mdstat 2>/dev/null | sed 's/^/   /'
echo "== Mounts"; df -h / /srv/akd-storage 2>/dev/null | sed 's/^/   /'
echo "== Network"; ip -br link | grep -v lo | sed 's/^/   /'
cores=$(nproc); ram=$(free -g | awk '/Mem:/{print $2}')
echo
[[ $cores -ge 4 ]] && echo "OK   $cores CPU threads" || echo "WARN only $cores CPU threads"
[[ $ram -ge 15 ]] && echo "OK   ${ram} GB RAM" || echo "WARN ${ram} GB RAM — 16 GB recommended"
grep -q md /proc/mdstat 2>/dev/null && echo "OK   software RAID (mdadm) present" || echo "INFO no mdadm RAID found — see the T40 guide, step 2"
mountpoint -q /srv/akd-storage && echo "OK   /srv/akd-storage mounted (recordings + backups disk)" || echo "INFO /srv/akd-storage not mounted — recordings and backups will stay on the system disk"
lsblk -d -o ROTA | grep -q 1 && echo "INFO spinning hard disks detected — HDD tuning will be applied"
