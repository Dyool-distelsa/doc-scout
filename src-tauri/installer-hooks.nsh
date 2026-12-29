; Removes the Explorer entries that the app adds from Settings, so that an
; uninstall leaves no menu item behind. An entry of another copy of the app is
; kept. The keys are the ones in src/shell_integration.rs.

!ifndef EXPLORER_CLASSES
  !define EXPLORER_CLASSES "Software\Classes"
!endif

!macro RemoveExplorerEntry KEY
  ReadRegStr $R7 HKCU "${EXPLORER_CLASSES}\${KEY}\command" ""
  StrLen $R8 '"$INSTDIR\'
  StrCpy $R7 $R7 $R8
  ${If} $R7 == '"$INSTDIR\'
    DeleteRegKey HKCU "${EXPLORER_CLASSES}\${KEY}"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    !insertmacro RemoveExplorerEntry "SystemFileAssociations\.json\shell\JSONScout"
    !insertmacro RemoveExplorerEntry "SystemFileAssociations\.md\shell\JSONScout"
    !insertmacro RemoveExplorerEntry "SystemFileAssociations\.markdown\shell\JSONScout"
    !insertmacro RemoveExplorerEntry "SystemFileAssociations\.yaml\shell\JSONScout"
    !insertmacro RemoveExplorerEntry "SystemFileAssociations\.yml\shell\JSONScout"
    !insertmacro RemoveExplorerEntry "SystemFileAssociations\.env\shell\JSONScout"
    !insertmacro RemoveExplorerEntry "SystemFileAssociations\.txt\shell\JSONScout"
    !insertmacro RemoveExplorerEntry "Directory\Background\shell\JSONScout"
    !insertmacro RemoveExplorerEntry "Directory\shell\JSONScout"
  ${EndIf}
!macroend
