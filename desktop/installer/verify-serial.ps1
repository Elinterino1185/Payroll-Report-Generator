param(
  [string]$SerialKey = "",
  [string]$SchoolName = "",
  [string]$SchoolId = ""
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

if ([string]::IsNullOrWhiteSpace($SchoolName)) {
  $SchoolName = [string]$env:PRG_SCHOOL_NAME
}
if ([string]::IsNullOrWhiteSpace($SchoolId)) {
  $SchoolId = [string]$env:PRG_SCHOOL_ID
}
if ([string]::IsNullOrWhiteSpace($SerialKey)) {
  $SerialKey = [string]$env:PRG_SERIAL_KEY
}

$cleanSchoolName = ([string]$SchoolName).Trim() -replace '\s+', ' '
$cleanSchoolId   = ([string]$SchoolId).Trim() -replace '\s+', ''
$sn              = ([string]$SerialKey).Trim().ToUpper() -replace '\s+', ''

if ([string]::IsNullOrWhiteSpace($cleanSchoolName)) {
  Write-Output "Please enter your School Name before installing."
  exit 2
}

if ([string]::IsNullOrWhiteSpace($cleanSchoolId)) {
  Write-Output "Please enter your School ID before installing."
  exit 2
}

if ($cleanSchoolId -notmatch '^[A-Za-z0-9\-]+$') {
  Write-Output "Invalid School ID format. Please use letters, numbers, or hyphens only."
  exit 2
}

if ([string]::IsNullOrWhiteSpace($sn)) {
  Write-Output "Please enter your Serial Number before installing."
  exit 2
}

if ($sn -notmatch '^PRG-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$') {
  Write-Output "Invalid Serial Number format. Expected format: PRG-XXXX-XXXX-XXXX."
  exit 2
}

$inputSchoolNameNorm = $cleanSchoolName.ToUpperInvariant()
$inputSchoolIdNorm   = $cleanSchoolId.ToUpperInvariant()

$projectId  = "manifest-classifier-43zd3"
$databaseId = "ai-studio-payrollgenerator-fb7b3d3a-78b7-4a12-8fc9-a873f27e2b65"
$apiKey     = "AIzaSyBz_9LdpNDGEfF40vAZe6SXaOeNff7HSRk"
$baseUrl    = "https://firestore.googleapis.com/v1/projects/$projectId/databases/$databaseId"

$getUri = "$baseUrl/documents/serial_keys/${sn}?key=$apiKey"

try {
  $doc = Invoke-RestMethod -Method Get -Uri $getUri -TimeoutSec 20
} catch {
  $statusCode = $null
  try {
    if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
      $statusCode = [int]$_.Exception.Response.StatusCode
    }
  } catch {}

  if ($statusCode -eq 404) {
    Write-Output "Serial Number '$sn' was not found. Please verify the code and try again."
    exit 3
  }
  if ($null -eq $statusCode) {
    Write-Output "Internet connection required. Unable to reach the online Serial Number verification server."
    exit 4
  }
  Write-Output "Online verification error (HTTP $statusCode). Please try again."
  exit 5
}

$status = ""
try {
  $status = [string]$doc.fields.status.stringValue
} catch {}

if ($status -eq "used") {
  Write-Output "Serial Number '$sn' has already been used. Each key can only be used once unless reactivated by the software owner."
  exit 6
}
if ($status -eq "revoked") {
  Write-Output "Serial Number '$sn' has been revoked. Please request an active Serial Number."
  exit 7
}
if ($status -ne "available") {
  Write-Output "Serial Number '$sn' is not active for installation."
  exit 8
}

$storedSchoolName = ""
$storedSchoolId = ""
try {
  if ($doc.fields.schoolName -and $doc.fields.schoolName.stringValue) {
    $storedSchoolName = ([string]$doc.fields.schoolName.stringValue).Trim() -replace '\s+', ' '
  }
} catch {}
try {
  if ($doc.fields.schoolId -and $doc.fields.schoolId.stringValue) {
    $storedSchoolId = ([string]$doc.fields.schoolId.stringValue).Trim() -replace '\s+', ''
  }
} catch {}

if ([string]::IsNullOrWhiteSpace($storedSchoolName) -or [string]::IsNullOrWhiteSpace($storedSchoolId)) {
  Write-Output "This Serial Number is not assigned to a School Name and School ID yet. Please ask the software owner to update or reissue this key."
  exit 11
}

if (($storedSchoolName.ToUpperInvariant() -ne $inputSchoolNameNorm) -or ($storedSchoolId.ToUpperInvariant() -ne $inputSchoolIdNorm)) {
  Write-Output "The School Name or School ID does not match Serial Number '$sn'. Please double-check all three entries and try again."
  exit 12
}

$currentCount = 0
try {
  if ($doc.fields.activationCount.integerValue) {
    $currentCount = [int]$doc.fields.activationCount.integerValue
  }
} catch {}
$nextCount = $currentCount + 1

$pcName = ([string]$env:COMPUTERNAME -replace '[^a-zA-Z0-9_\-\s]', '').Trim()
if ([string]::IsNullOrWhiteSpace($pcName)) {
  $pcName = "Windows-PC"
}
if ($pcName.Length -gt 60) {
  $pcName = $pcName.Substring(0, 60)
}

$commitBody = @{
  writes = @(
    @{
      update = @{
        name = "projects/$projectId/databases/$databaseId/documents/serial_keys/$sn"
        fields = @{
          status = @{ stringValue = "used" }
          usedMachine = @{ stringValue = $pcName }
          activationCount = @{ integerValue = [string]$nextCount }
        }
      }
      updateMask = @{
        fieldPaths = @("status", "usedMachine", "activationCount")
      }
      updateTransforms = @(
        @{ fieldPath = "usedAt"; setToServerValue = "REQUEST_TIME" },
        @{ fieldPath = "updatedAt"; setToServerValue = "REQUEST_TIME" }
      )
      currentDocument = @{
        updateTime = [string]$doc.updateTime
      }
    }
  )
} | ConvertTo-Json -Depth 10 -Compress

$commitUri = "$baseUrl/documents:commit?key=$apiKey"

try {
  $null = Invoke-RestMethod -Method Post -Uri $commitUri -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes($commitBody)) -TimeoutSec 20
} catch {
  $commitCode = $null
  try {
    if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
      $commitCode = [int]$_.Exception.Response.StatusCode
    }
  } catch {}
  if ($commitCode -eq 400 -or $commitCode -eq 409) {
    Write-Output "This Serial Number was just claimed or changed. Please use another key or ask the owner to reactivate it."
    exit 9
  }
  Write-Output "Unable to complete online activation. Please check your internet connection and try again."
  exit 10
}

Write-Output "VERIFIED:$sn"
exit 0
