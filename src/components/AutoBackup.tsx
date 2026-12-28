// The daily automatic backup (Data → Backup, "Copia automática"): once a day,
// when the app opens or comes back on screen, a full backup is written into
// the folder chosen on this computer, and only the newest copies are kept.
// Nothing leaves the computer (only what that folder itself syncs).
// Browsers sometimes forget the folder's permission (e.g. after a restart):
// then a small notice asks for one click to allow it and save.
import { useCallback, useEffect, useState } from 'react'
import * as repo from '../data/repo'
import { useI18n } from '../i18n'
import { AUTO_BACKUPS_KEPT, autoBackupDue, BACKUP_PREFIX, backupFileName, buildBackup } from '../logic/exchange'
import { todayISO } from '../logic/weeks'
import { ensurePermission, hasPermission, pruneFolder, writeToFolder } from '../data/files'

/** Writes today's backup into the folder and keeps the newest copies. */
export async function saveBackupTo(folder: FileSystemDirectoryHandle): Promise<string> {
  const now = new Date()
  const name = backupFileName(todayISO(now))
  const text = JSON.stringify(buildBackup(await repo.exportAll(), now.toISOString(), await repo.exportSettings()), null, 2)
  await writeToFolder(folder, name, text)
  await repo.setSetting('lastBackupAt', now.toISOString())
  try {
    await pruneFolder(folder, BACKUP_PREFIX, AUTO_BACKUPS_KEPT)
  } catch {
    // keeping old copies is harmless
  }
  return name
}

export default function AutoBackupHost() {
  const { t } = useI18n()
  const a = t.data.backup
  const [needsClick, setNeedsClick] = useState(false)
  const [done, setDone] = useState('')

  const check = useCallback(async () => {
    if (!(await repo.getSetting('autoBackup'))) return setNeedsClick(false)
    const folder = await repo.getSetting('backupDirHandle')
    if (!folder) return
    if (!autoBackupDue(await repo.getSetting('lastBackupAt'), todayISO(), (iso) => todayISO(new Date(iso)))) return setNeedsClick(false)
    if (!(await hasPermission(folder))) return setNeedsClick(true)
    try {
      await saveBackupTo(folder)
      setNeedsClick(false)
    } catch {
      setNeedsClick(true)
    }
  }, [])

  useEffect(() => {
    void check()
    const onShow = () => document.visibilityState === 'visible' && void check()
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [check])

  const allow = async () => {
    const folder = await repo.getSetting('backupDirHandle')
    if (!folder || !(await ensurePermission(folder))) return
    const name = await saveBackupTo(folder)
    setNeedsClick(false)
    setDone(a.savedFolder(name, folder.name))
    setTimeout(() => setDone(''), 4000)
  }

  if (!needsClick && !done) return null
  return (
    <div className="auto-backup-note" role="status">
      {done || (
        <>
          <span>{a.autoNeedsClick}</span>
          <button className="btn small primary" onClick={allow}>
            {a.autoAllow}
          </button>
          <button className="link small-text" onClick={() => setNeedsClick(false)}>
            {a.autoLater}
          </button>
        </>
      )}
    </div>
  )
}
