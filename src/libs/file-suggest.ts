import { AbstractInputSuggest, App, TFile, Vault } from 'obsidian';

/**
 * Type-ahead file picker for a text input: lists vault files whose path contains the typed text.
 * By default only markdown notes are offered; pass a filter to change that.
 */
export class FileSuggest extends AbstractInputSuggest<TFile> {
  private vault: Vault;
  private onPick: (f: TFile) => void;
  private filter: (f: TFile) => boolean;

  /**
   * @param app - The Obsidian app.
   * @param inputEl - The text input to attach to.
   * @param onPick - Called with the file the user chooses.
   * @param filter - Which files to offer (default: markdown notes).
   */
  constructor(
    app: App,
    inputEl: HTMLInputElement,
    onPick: (f: TFile) => void,
    filter: (f: TFile) => boolean = (f) => f.extension === 'md',
  ) {
    super(app, inputEl);
    this.vault = app.vault;
    this.onPick = onPick;
    this.filter = filter;
  }

  protected getSuggestions(query: string): TFile[] {
    const q = query.toLowerCase();
    return this.vault.getFiles()
      .filter((f) => this.filter(f) && f.path.toLowerCase().includes(q))
      .slice(0, 50);
  }

  renderSuggestion(f: TFile, el: HTMLElement): void {
    el.setText(f.path);
  }

  selectSuggestion(f: TFile): void {
    this.setValue(f.path);
    this.onPick(f);
    this.close();
  }
}