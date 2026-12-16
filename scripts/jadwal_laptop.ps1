# Pasang jadwal Windows untuk pekerjaan laptop IDX Lite (data BEI + broker summary).
# Jalankan SEKALI dari PowerShell biasa (tidak perlu Administrator):
#   powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\<user>\idx-lite\scripts\jadwal_laptop.ps1"
# atau salin isi file ini ke PowerShell.
#
# Membuat satu tugas "IDX Lite Laptop" dengan dua pemicu:
#   - Senin-Jumat 17:00
#   - setiap login Windows (tertunda 3 menit), supaya hari yang terlewat saat laptop mati langsung terkejar
# Pengaturan "jalankan secepatnya bila jadwal terlewat" ikut dinyalakan.
# Tugas hanya menjalankan skrip di salinan repo di laptopmu sendiri; GitHub tidak bisa memicunya.
param([string]$Distro = "Ubuntu")

$cmd = "~/idx-lite/scripts/bei_lokal.sh >> ~/idx-lite-bei.log 2>&1"
$action = New-ScheduledTaskAction -Execute "wsl.exe" -Argument "-d $Distro -e bash -lc `"$cmd`""
$daily = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday,Tuesday,Wednesday,Thursday,Friday -At 17:00
$logon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$logon.Delay = "PT3M"
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
            -ExecutionTimeLimit (New-TimeSpan -Hours 1) -MultipleInstances IgnoreNew
Unregister-ScheduledTask -TaskName "IDX Lite BEI" -Confirm:$false -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName "IDX Lite Laptop" -Action $action -Trigger $daily, $logon -Settings $settings `
  -Description "Ambil data BEI dan broker summary untuk IDX Lite, lalu terbitkan ke GitHub Pages" -Force | Out-Null
Write-Host "Tugas 'IDX Lite Laptop' terpasang. Uji sekarang: Start-ScheduledTask -TaskName 'IDX Lite Laptop'"
Write-Host "Log: di WSL jalankan  tail -30 ~/idx-lite-bei.log"
