# Cria um atalho .lnk com AppUserModelID, para o ícone fixado na barra de tarefas
# ser o mesmo da janela aberta do MyLayer Studio.
param(
  [Parameter(Mandatory)] [string] $Atalho,
  [Parameter(Mandatory)] [string] $Alvo,
  [Parameter(Mandatory)] [string] $AppId,
  [string] $Descricao = ''
)

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

namespace MyLayer {
  [ComImport, Guid("00021401-0000-0000-C000-000000000046")] class CShellLink {}

  [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
  interface IShellLinkW {
    void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] System.Text.StringBuilder f, int c, IntPtr d, uint fl);
    void GetIDList(out IntPtr p);
    void SetIDList(IntPtr p);
    void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] System.Text.StringBuilder s, int c);
    void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string s);
    void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] System.Text.StringBuilder s, int c);
    void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string s);
    void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] System.Text.StringBuilder s, int c);
    void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string s);
    void GetHotkey(out short h);
    void SetHotkey(short h);
    void GetShowCmd(out int c);
    void SetShowCmd(int c);
    void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] System.Text.StringBuilder s, int c, out int i);
    void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string s, int i);
    void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string s, uint r);
    void Resolve(IntPtr h, uint f);
    void SetPath([MarshalAs(UnmanagedType.LPWStr)] string s);
  }

  [StructLayout(LayoutKind.Sequential, Pack = 4)]
  struct PropertyKey { public Guid fmtid; public uint pid; }

  [StructLayout(LayoutKind.Explicit)]
  struct PropVariant {
    [FieldOffset(0)] public ushort vt;
    [FieldOffset(8)] public IntPtr p;
  }

  [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
  interface IPropertyStore {
    void GetCount(out uint c);
    void GetAt(uint i, out PropertyKey k);
    void GetValue(ref PropertyKey k, out PropVariant v);
    void SetValue(ref PropertyKey k, ref PropVariant v);
    void Commit();
  }

  public static class Atalho {
    public static void Criar(string atalho, string alvo, string appId, string descricao) {
      var link = (IShellLinkW)new CShellLink();
      link.SetPath(alvo);
      link.SetWorkingDirectory(System.IO.Path.GetDirectoryName(alvo));
      link.SetIconLocation(alvo, 0);
      link.SetDescription(descricao);

      var loja = (IPropertyStore)link;
      var chave = new PropertyKey { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid = 5 };
      var valor = new PropVariant { vt = 31, p = Marshal.StringToCoTaskMemUni(appId) }; // VT_LPWSTR
      loja.SetValue(ref chave, ref valor);
      loja.Commit();
      Marshal.FreeCoTaskMem(valor.p);

      ((IPersistFile)link).Save(atalho, true);
    }
  }
}
'@

[MyLayer.Atalho]::Criar($Atalho, $Alvo, $AppId, $Descricao)
