; Pesan saat uninstall (Fase 12.7): data pengguna sengaja TIDAK ikut terhapus (deleteAppDataOnUninstall: false).
; /SD IDOK: uninstall senyap (tes) tidak menunggu klik.
!macro customUnInstall
  MessageBox MB_OK|MB_ICONINFORMATION "Works was removed.$\r$\n$\r$\nYour conversations, memories and settings were kept in:$\r$\n$APPDATA\Works$\r$\n$\r$\nDelete that folder if you also want to remove your data." /SD IDOK
!macroend
