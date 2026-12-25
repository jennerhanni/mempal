/*
 * MemPal Plugin for Obsidian
 * Copyright (c) 2026 Jenner Hanni
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * Licensed under the GNU General Public License v3.0.
 * See the LICENSE file in the repository root.
*/

import { App, Component, TFile } from "obsidian";
import type MemPal from '../main.js'

/****************************************************/
/* This interface defines the full plugin settings  */
/* object written to or read from data.json. 		*/
/****************************************************/

export interface MemPalSettings {
  enabled: boolean;
  mode: 'fast' | 'thorough';
  initAlternateFolder: string;
  initUseDataFolder: boolean;
  templatesSourceFolder: string;
  ertDestFolder: string;
  ertStripBrackets: boolean;
  ertExportCustomTemplates: string;
  ertCombineTemplates: boolean;
  orphanNoteProperty: string;
  orphanNoteKeyword: string;
  reorderCustomTemplates: string;
  hideOtherRibbonIcons: boolean;
  showExpandedRibbon: boolean;
  ribbonItems: RibbonItem[];
  stripEmojis: boolean;
  globalTemplateFolder: string;
  projectsRootFolder: string;
  viewsRootFolder: string;
  zoteroFolder: string;
  sitesDefaultView: string;
  properties: string[];
  templates: string[];
  views: string[];
}

/** Undocumented ribbon method Obsidian itself uses when a plugin unloads. */
export interface RibbonInternals {
  removeRibbonAction?(id: string): void;
}

// defines an icon on obsidian's lefthand ribbon 
export interface RibbonItem {
  tooltip: string;   // unique; also the button's hover label
  icon: string;      // Lucide icon name
  file: string;      // vault path of a markdown note
  color: string;     // '#rrggbb', or '' for the theme color
}

/** History  */
export interface HistoryEntry { site: TFile; page: TFile }

/** Comparison operators supported by a {@link Condition}, matching Bases property filters. */
export type Operator =
  | 'is' | 'isNot'
  | 'startsWith' | 'doesNotStartWith'
  | 'endsWith' | 'doesNotEndWith'
  | 'isEmpty' | 'isNotEmpty'
  | 'contains' | 'doesNotContain'
  | 'containsAllOf' | 'doesNotContainAllOf'
  | 'containsAnyOf' | 'doesNotContainAnyOf';

/** A single frontmatter property test. */
export interface Condition {
  /** Frontmatter property name (case-insensitive). */
  property: string;
  /** Operator to apply. */
  op: Operator;
  /** Target value(s). Omitted for `isEmpty` and `isNotEmpty`. */
  value?: string | string[];
}

/** A logical group combining child nodes with `and`, `or`, or `not`. */
export interface Group {
  op: 'and' | 'or' | 'not';
  children: QueryNode[];
}

/** A node in a query tree: either a {@link Condition} or a {@link Group}. */
export type QueryNode = Condition | Group;

/** A declarative query: an optional filter tree and an optional sort. */
export interface QueryDef {
  /** Filter tree. When omitted, all indexed files match. */
  where?: QueryNode;
  /** Sort key (a property name, `basename`, or `path`) and direction. */
  sort?: { key: string; direction: 'asc' | 'desc' };
}

export type QueryArgs = { 
  value?: string; 
  property?: string; 
  op?: Operator 
};

export type QueryEntry = QueryDef | ((args: QueryArgs) => QueryDef);

/**
 * DFile stores path, basename, frontmatter, and body. `tFile` is null when,
 * for example, storing CSV import rows without an associated existing vault file.
 */
export interface DFile {
  tFile: TFile | null;
  path: string;
  basename: string;
  fm: Record<string, any>;
  body: string;
}

/** A row action in settings: an icon button that receives the site's DFile when clicked. */
export interface ViewAction {
  step: number;
  icon: string;
  tooltip: string;
  closeSettings?: boolean;
  danger?: boolean;
  run: (app: App, 
        d: DFile, 
        settings: MemPalSettings, 
        plugin: MemPal) => void | Promise<void>;
}

/** What md() needs to turn one page's markdown into HTML for the leaf or the build. */
export interface MdContext {
  app: App;
  component: Component;
  mode: 'leaf' | 'build';
  page: DFile;
  /** Vault path -> destination filename, for published files only. */
  destMap: Map<string, string>;
  /** Returns the URL an image file is served from in this mode. */
  imageUrl: (f: TFile) => string | Promise<string>;
  /** Strip emoji from the text of links and headings. */
  stripEmojis?: boolean;
  /** Render all pages into one document: internal links become #anchors instead of <name>.html. */
  combined?: boolean;
    /** Settings, needed for citation templates. Omit to leave [@key] text untouched. */
  settings?: MemPalSettings;
}