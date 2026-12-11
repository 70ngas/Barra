; Personalización del instalador de Barra
!include nsDialogs.nsh

!define MUI_WELCOMEPAGE_TITLE "Bienvenido a Barra"
!define MUI_WELCOMEPAGE_TEXT "Este instalador añadirá Barra, un dock flotante para Windows 10 y 11 con módulos en vivo: asistente, música, sistema, eventos, tareas, notas y más.$\r$\n$\r$\nEn las siguientes pantallas verás una vista previa y podrás elegir qué módulos activar."
!define MUI_FINISHPAGE_TITLE "Barra está lista"
!define MUI_FINISHPAGE_TEXT "La instalación se ha completado con tus módulos seleccionados. Puedes cambiar los módulos o la configuración en cualquier momento desde la barra."

Var GalRealBmp
Var GalIlluBmp
Var GalImg1
Var GalImg2
Var ModulesDialog

Var BtnPresetRec
Var BtnPresetAll
Var BtnPresetMin

Var CbAsistente
Var CbMusica
Var CbSistema
Var CbAgenda
Var CbTareas
Var CbNotas
Var CbCalendario
Var CbBuscador
Var CbClima
Var CbEnfoque
Var CbGithub
Var CbLimites
Var CbAutostart

Var ModAsistente
Var ModMusica
Var ModSistema
Var ModAgenda
Var ModTareas
Var ModNotas
Var ModCalendario
Var ModBuscador
Var ModClima
Var ModEnfoque
Var ModGithub
Var ModLimites
Var OptAutostart

Function GalleryPage
  Call SkipIfPassive

  !insertmacro MUI_HEADER_TEXT "Así se ve Barra" "Un dock flotante con módulos en vivo en el borde de tu pantalla"

  SetOutPath "$PLUGINSDIR"
  File "${__FILEDIR__}\..\icons\gallery_real.bmp"
  File "${__FILEDIR__}\..\icons\gallery_illustration.bmp"

  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}

  ${NSD_CreateBitmap} 0 4u 100% 45u ""
  Pop $GalRealBmp
  ${NSD_SetStretchedImage} $GalRealBmp "$PLUGINSDIR\gallery_real.bmp" $GalImg1

  ${NSD_CreateBitmap} 0 53u 100% 85u ""
  Pop $GalIlluBmp
  ${NSD_SetStretchedImage} $GalIlluBmp "$PLUGINSDIR\gallery_illustration.bmp" $GalImg2

  nsDialogs::Show

  ${NSD_FreeImage} $GalImg1
  ${NSD_FreeImage} $GalImg2
FunctionEnd

Function OnPresetRecommended
  ${NSD_Check} $CbAsistente
  ${NSD_Check} $CbMusica
  ${NSD_Check} $CbSistema
  ${NSD_Check} $CbAgenda
  ${NSD_Check} $CbTareas
  ${NSD_Check} $CbClima
  ${NSD_Uncheck} $CbNotas
  ${NSD_Uncheck} $CbCalendario
  ${NSD_Uncheck} $CbBuscador
  ${NSD_Uncheck} $CbEnfoque
  ${NSD_Uncheck} $CbGithub
  ${NSD_Uncheck} $CbLimites
FunctionEnd

Function OnPresetAll
  ${NSD_Check} $CbAsistente
  ${NSD_Check} $CbMusica
  ${NSD_Check} $CbSistema
  ${NSD_Check} $CbAgenda
  ${NSD_Check} $CbTareas
  ${NSD_Check} $CbNotas
  ${NSD_Check} $CbCalendario
  ${NSD_Check} $CbBuscador
  ${NSD_Check} $CbClima
  ${NSD_Check} $CbEnfoque
  ${NSD_Check} $CbGithub
  ${NSD_Check} $CbLimites
FunctionEnd

Function OnPresetMinimal
  ${NSD_Check} $CbAsistente
  ${NSD_Uncheck} $CbMusica
  ${NSD_Check} $CbSistema
  ${NSD_Uncheck} $CbAgenda
  ${NSD_Check} $CbTareas
  ${NSD_Uncheck} $CbNotas
  ${NSD_Uncheck} $CbCalendario
  ${NSD_Uncheck} $CbBuscador
  ${NSD_Uncheck} $CbClima
  ${NSD_Uncheck} $CbEnfoque
  ${NSD_Uncheck} $CbGithub
  ${NSD_Uncheck} $CbLimites
FunctionEnd

Function SelectModulesPage
  StrCpy $ModAsistente ${BST_CHECKED}
  StrCpy $ModMusica ${BST_CHECKED}
  StrCpy $ModSistema ${BST_CHECKED}
  StrCpy $ModAgenda ${BST_CHECKED}
  StrCpy $ModTareas ${BST_CHECKED}
  StrCpy $ModClima ${BST_CHECKED}
  Call SkipIfPassive

  !insertmacro MUI_HEADER_TEXT "Elige tus módulos" "Personaliza qué módulos quieres ver al iniciar Barra"

  nsDialogs::Create 1018
  Pop $ModulesDialog
  ${If} $ModulesDialog == error
    Abort
  ${EndIf}

  ${NSD_CreateButton} 0 4u 74u 14u "Recomendados"
  Pop $BtnPresetRec
  ${NSD_OnClick} $BtnPresetRec OnPresetRecommended

  ${NSD_CreateButton} 78u 4u 52u 14u "Todos"
  Pop $BtnPresetAll
  ${NSD_OnClick} $BtnPresetAll OnPresetAll

  ${NSD_CreateButton} 134u 4u 56u 14u "Mínimo"
  Pop $BtnPresetMin
  ${NSD_OnClick} $BtnPresetMin OnPresetMinimal

  ; Nombres y orden iguales que en la app (MODULES en src/modules.js):
  ; asistente, musica, sistema, agenda, tareas, notas, calendario,
  ; buscador, clima, pomodoro, github, limites.
  ${NSD_CreateCheckbox} 0 26u 48% 10u "Asistente"
  Pop $CbAsistente
  ${NSD_Check} $CbAsistente

  ${NSD_CreateCheckbox} 52% 26u 48% 10u "Música"
  Pop $CbMusica
  ${NSD_Check} $CbMusica

  ${NSD_CreateCheckbox} 0 38u 48% 10u "Sistema"
  Pop $CbSistema
  ${NSD_Check} $CbSistema

  ${NSD_CreateCheckbox} 52% 38u 48% 10u "Eventos"
  Pop $CbAgenda
  ${NSD_Check} $CbAgenda

  ${NSD_CreateCheckbox} 0 50u 48% 10u "Tareas"
  Pop $CbTareas
  ${NSD_Check} $CbTareas

  ${NSD_CreateCheckbox} 52% 50u 48% 10u "Notas"
  Pop $CbNotas

  ${NSD_CreateCheckbox} 0 62u 48% 10u "Calendario"
  Pop $CbCalendario

  ${NSD_CreateCheckbox} 52% 62u 48% 10u "Buscador"
  Pop $CbBuscador

  ${NSD_CreateCheckbox} 0 74u 48% 10u "Clima"
  Pop $CbClima
  ${NSD_Check} $CbClima

  ${NSD_CreateCheckbox} 52% 74u 48% 10u "Enfoque"
  Pop $CbEnfoque

  ${NSD_CreateCheckbox} 0 86u 48% 10u "GitHub"
  Pop $CbGithub

  ${NSD_CreateCheckbox} 52% 86u 48% 10u "Cuotas IA"
  Pop $CbLimites

  ${NSD_CreateHLine} 0 103u 100% 1u ""
  Pop $0

  ${NSD_CreateCheckbox} 0 110u 100% 11u "Iniciar Barra automáticamente al encender Windows"
  Pop $CbAutostart

  nsDialogs::Show
FunctionEnd

Function SelectModulesLeave
  ${NSD_GetState} $CbAsistente  $ModAsistente
  ${NSD_GetState} $CbMusica     $ModMusica
  ${NSD_GetState} $CbSistema    $ModSistema
  ${NSD_GetState} $CbAgenda     $ModAgenda
  ${NSD_GetState} $CbTareas     $ModTareas
  ${NSD_GetState} $CbNotas      $ModNotas
  ${NSD_GetState} $CbCalendario $ModCalendario
  ${NSD_GetState} $CbBuscador   $ModBuscador
  ${NSD_GetState} $CbClima      $ModClima
  ${NSD_GetState} $CbEnfoque    $ModEnfoque
  ${NSD_GetState} $CbGithub     $ModGithub
  ${NSD_GetState} $CbLimites    $ModLimites
  ${NSD_GetState} $CbAutostart  $OptAutostart
FunctionEnd

!macro NSIS_HOOK_POSTINSTALL
  ClearErrors
  FileOpen $9 "$INSTDIR\selected_modules.txt" w
  IfErrors modules_done

  ${If} $ModAsistente == ${BST_CHECKED}
    FileWrite $9 "asistente$\r$\n"
  ${EndIf}
  ${If} $ModMusica == ${BST_CHECKED}
    FileWrite $9 "musica$\r$\n"
  ${EndIf}
  ${If} $ModSistema == ${BST_CHECKED}
    FileWrite $9 "sistema$\r$\n"
  ${EndIf}
  ${If} $ModAgenda == ${BST_CHECKED}
    FileWrite $9 "agenda$\r$\n"
  ${EndIf}
  ${If} $ModTareas == ${BST_CHECKED}
    FileWrite $9 "tareas$\r$\n"
  ${EndIf}
  ${If} $ModNotas == ${BST_CHECKED}
    FileWrite $9 "notas$\r$\n"
  ${EndIf}
  ${If} $ModCalendario == ${BST_CHECKED}
    FileWrite $9 "calendario$\r$\n"
  ${EndIf}
  ${If} $ModBuscador == ${BST_CHECKED}
    FileWrite $9 "buscador$\r$\n"
  ${EndIf}
  ${If} $ModClima == ${BST_CHECKED}
    FileWrite $9 "clima$\r$\n"
  ${EndIf}
  ${If} $ModEnfoque == ${BST_CHECKED}
    FileWrite $9 "pomodoro$\r$\n"
  ${EndIf}
  ${If} $ModGithub == ${BST_CHECKED}
    FileWrite $9 "github$\r$\n"
  ${EndIf}
  ${If} $ModLimites == ${BST_CHECKED}
    FileWrite $9 "limites$\r$\n"
  ${EndIf}

  FileClose $9
modules_done:

  ${If} $OptAutostart == ${BST_CHECKED}
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\""
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$INSTDIR\selected_modules.txt"
!macroend
