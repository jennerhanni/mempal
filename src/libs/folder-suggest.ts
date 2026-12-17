import { AbstractInputSuggest, App, TFolder, Vault } from 'obsidian';

/**
 * Type-ahead folder picker for a text input: lists vault folders whose path contains the typed text.
 * The vault root is offered as `/` only when includeRoot is true.
 */
export class FolderSuggest extends AbstractInputSuggest<TFolder> {
  private vault: Vault;
  private onPick: (f: TFolder) => void;
  private includeRoot: boolean;

  /**
   * @param app - The Obsidian app.
   * @param inputEl - The text input to attach to.
   * @param onPick - Called with the folder the user chooses.
   * @param includeRoot - Offer the vault root (`/`) as a choice (default: false).
   */
  constructor(
    app: App,
    inputEl: HTMLInputElement,
    onPick: (f: TFolder) => void,
    includeRoot = false,
  ) {
    super(app, inputEl);
    this.vault = app.vault;
    this.onPick = onPick;
    this.includeRoot = includeRoot;
  }

  protected getSuggestions(query: string): TFolder[] {
    const q = query.toLowerCase();
    return this.vault.getAllFolders(this.includeRoot)
      .filter((f) => f.path.toLowerCase().includes(q))
      .sort((a, b) => a.path.localeCompare(b.path))
      .slice(0, 50);
  }

  renderSuggestion(f: TFolder, el: HTMLElement): void {
    el.setText(f.path);
  }

  selectSuggestion(f: TFolder): void {
    this.setValue(f.path);
    this.onPick(f);
    this.close();
  }
}