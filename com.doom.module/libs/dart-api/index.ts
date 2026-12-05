import React from "react";

/**
 * Stand-in for the platform dart-api used by Dr.DART / Dart-IDE.
 * The real library is installed into this folder by the Dart-IDE
 * "Install and update library" action. Screen and service class names
 * must stay stable: System, BaseModule, ModuleScreen, ModuleService.
 */
export interface ModulePackageInfo {
  [key: string]: unknown;
}

export type ScreenClass = new (...args: any[]) => ModuleScreen;
export type ServiceClass = new (...args: any[]) => ModuleService;

export class System {
  static creator: ((info: ModulePackageInfo) => BaseModule) | null = null;

  static registerModuleMainClassCreator(
    creator: (info: ModulePackageInfo) => BaseModule
  ): void {
    System.creator = creator;
  }
}

export class BaseModule {
  modulePackageInfo: ModulePackageInfo;

  constructor(modulePackageInfo: ModulePackageInfo) {
    this.modulePackageInfo = modulePackageInfo;
  }

  getModuleScreen(_componentId: string): ScreenClass | null {
    return null;
  }

  getModuleService(_componentId: string): ServiceClass | null {
    return null;
  }

  onModulePackageInstalled(): void {}

  onModulePackageUpdated(_oldVersion: string, _newVersion: string): void {}
}

export class ModuleScreen extends React.Component {
  systemTheme: unknown = null;
}

export class ModuleService {
  onStart(): void {}

  onStop(): void {}
}
