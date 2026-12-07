import { BaseModule, ModuleScreen, ModuleScreenProps, ModuleService, System } from "dart-api";
import { ThemeProvider, createTheme, Theme } from "@mui/material/styles";
import React from "react";
import { DoomView } from "./DoomView";

(() => {
  System.registerModuleMainClassCreator((modulePackageInfo) => new Module(modulePackageInfo));
})();

class Module extends BaseModule {
  getModuleScreen(componentId: string) {
    if (componentId === "DoomScreen") return DoomScreen;
    return null;
  }

  getModuleService(componentId: string) {
    if (componentId === "DoomService") return DoomService;
    return null;
  }
}

class DoomScreen extends ModuleScreen {
  constructor(props: ModuleScreenProps) {
    super(props);
  }

  render(): React.ReactNode {
    return (
      <ThemeProvider theme={resolveTheme(this.systemTheme)}>
        <DoomView />
      </ThemeProvider>
    );
  }
}

class DoomService extends ModuleService {
  onStart(): void {}

  onStop(): void {}
}

function resolveTheme(value: unknown): Theme {
  if (value && typeof value === "object" && "palette" in value) return value as Theme;
  return createTheme({
    palette: {
      mode: "dark",
      primary: { main: "#c4312e" },
      background: { default: "#121418", paper: "#1b2028" },
    },
  });
}
