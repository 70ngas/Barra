use std::process::Command;

/// Lanza un proceso sin abrir una consola visible en Windows.
/// Barra es una app de ventana: sin este flag, cada `python`, `powershell`
/// o `cmd` abriría una ventana negra delante del usuario.
pub(crate) fn hidden(cmd: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}
