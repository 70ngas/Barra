; Personalización del instalador de Barra
!include nsDialogs.nsh

!define MUI_WELCOMEPAGE_TITLE "Bienvenido a Barra"
!define MUI_WELCOMEPAGE_TEXT "Este instalador añadirá Barra, un dock flotante para Windows con módulos en vivo: asistente de voz, música, sistema, eventos, tareas, clima y más.$\r$\n$\r$\nEn la siguiente pantalla podrás elegir qué módulos quieres activar."
!define MUI_FINISHPAGE_TITLE "Barra está lista"
!define MUI_FINISHPAGE_TEXT "Se han instalado los módulos seleccionados. Abre Barra desde el menú Inicio para empezar."

Var GalRealBmp
Var GalIlluBmp
Var GalImg1
Var GalImg2
Var ModulesDialog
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

Function GalleryPage
  SetOutPath "$PLUGINSDIR"
  File "C:\Users\70ngas\Downloads\Proyecto Barra-App\barra-app\src-tauri\icons\gallery_real.bmp"
  File "C:\Users\70ngas\Downloads\Proyecto Barra-App\barra-app\src-tauri\icons\gallery_illustration.bmp"

  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0 0 100% 14u "Así se ve Barra"
  Pop $0
  ${NSD_CreateLabel} 0 16u 100% 10u "Un dock flotante con módulos en vivo en el borde de tu pantalla."
  Pop $0

  ${NSD_CreateBitmap} 0 34u 100% 56u ""
  Pop $GalRealBmp
  ${NSD_SetImage} $GalRealBmp "$PLUGINSDIR\gallery_real.bmp" $GalImg1

  ${NSD_CreateBitmap} 0 96u 100% 104u ""
  Pop $GalIlluBmp
  ${NSD_SetImage} $GalIlluBmp "$PLUGINSDIR\gallery_illustration.bmp" $GalImg2

  nsDialogs::Show
FunctionEnd

!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$INSTDIR\selected_modules.txt"
!macroend

Function SelectModulesPage
  nsDialogs::Create 1018
  Pop $ModulesDialog
  ${If} $ModulesDialog == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0 0 100% 14u "Elige los módulos que quieres ver en la barra"
  Pop $0
  ${NSD_CreateLabel} 0 16u 100% 9u "Podrás cambiarlos después con el botón + de la barra."
  Pop $0

  ${NSD_CreateCheckbox} 0 32u 48% 9u "Asistente de voz"
  Pop $CbAsistente
  ${NSD_SetState} $CbAsistente ${BST_CHECKED}

  ${NSD_CreateCheckbox} 52% 32u 48% 9u "Música"
  Pop $CbMusica
  ${NSD_SetState} $CbMusica ${BST_CHECKED}

  ${NSD_CreateCheckbox} 0 44u 48% 9u "Sistema (CPU/RAM/GPU)"
  Pop $CbSistema
  ${NSD_SetState} $CbSistema ${BST_CHECKED}

  ${NSD_CreateCheckbox} 52% 44u 48% 9u "Eventos"
  Pop $CbAgenda
  ${NSD_SetState} $CbAgenda ${BST_CHECKED}

  ${NSD_CreateCheckbox} 0 56u 48% 9u "Tareas"
  Pop $CbTareas
  ${NSD_SetState} $CbTareas ${BST_CHECKED}

  ${NSD_CreateCheckbox} 52% 56u 48% 9u "Notas"
  Pop $CbNotas

  ${NSD_CreateCheckbox} 0 68u 48% 9u "Calendario"
  Pop $CbCalendario

  ${NSD_CreateCheckbox} 52% 68u 48% 9u "Buscador de apps"
  Pop $CbBuscador

  ${NSD_CreateCheckbox} 0 80u 48% 9u "Clima en vivo"
  Pop $CbClima

  ${NSD_CreateCheckbox} 52% 80u 48% 9u "Enfoque / Pomodoro"
  Pop $CbEnfoque

  ${NSD_CreateCheckbox} 0 92u 48% 9u "GitHub"
  Pop $CbGithub

  ${NSD_CreateCheckbox} 52% 92u 48% 9u "Cuotas de IA"
  Pop $CbLimites

  nsDialogs::Show
FunctionEnd

Function SelectModulesLeave
  ClearErrors
  FileOpen $9 "$INSTDIR\selected_modules.txt" w
  IfErrors modules_done

  ${NSD_GetState} $CbAsistente $0
  ${If} $0 == ${BST_CHECKED}
    FileWrite $9 "asistente$\r$\n"
  ${EndIf}
  ${NSD_GetState} $CbMusica $0
  ${If} $0 == ${BST_CHECKED}
    FileWrite $9 "musica$\r$\n"
  ${EndIf}
  ${NSD_GetState} $CbSistema $0
  ${If} $0 == ${BST_CHECKED}
    FileWrite $9 "sistema$\r$\n"
  ${EndIf}
  ${NSD_GetState} $CbAgenda $0
  ${If} $0 == ${BST_CHECKED}
    FileWrite $9 "agenda$\r$\n"
  ${EndIf}
  ${NSD_GetState} $CbTareas $0
  ${If} $0 == ${BST_CHECKED}
    FileWrite $9 "tareas$\r$\n"
  ${EndIf}
  ${NSD_GetState} $CbNotas $0
  ${If} $0 == ${BST_CHECKED}
    FileWrite $9 "notas$\r$\n"
  ${EndIf}
  ${NSD_GetState} $CbCalendario $0
  ${If} $0 == ${BST_CHECKED}
    FileWrite $9 "calendario$\r$\n"
  ${EndIf}
  ${NSD_GetState} $CbBuscador $0
  ${If} $0 == ${BST_CHECKED}
    FileWrite $9 "buscador$\r$\n"
  ${EndIf}
  ${NSD_GetState} $CbClima $0
  ${If} $0 == ${BST_CHECKED}
    FileWrite $9 "clima$\r$\n"
  ${EndIf}
  ${NSD_GetState} $CbEnfoque $0
  ${If} $0 == ${BST_CHECKED}
    FileWrite $9 "pomodoro$\r$\n"
  ${EndIf}
  ${NSD_GetState} $CbGithub $0
  ${If} $0 == ${BST_CHECKED}
    FileWrite $9 "github$\r$\n"
  ${EndIf}
  ${NSD_GetState} $CbLimites $0
  ${If} $0 == ${BST_CHECKED}
    FileWrite $9 "limites$\r$\n"
  ${EndIf}

  FileClose $9
modules_done:
FunctionEnd
