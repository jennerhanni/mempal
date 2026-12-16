[**mempal**](../README.md)

***

[mempal](../globals.md) / default

# Class: default

Defined in: src/main.ts:34

***********************************************************************

## Extends

- `Plugin`

## Constructors

### Constructor

> **new default**(`app`, `manifest`): `MemPal`

Defined in: node\_modules/obsidian/obsidian.d.ts:7184

#### Parameters

##### app

`App`

The app instance.

##### manifest

`PluginManifest`

The plugin manifest.

#### Returns

`MemPal`

#### Inherited from

`Plugin.constructor`

## Properties

### app

> **app**: `App`

Defined in: node\_modules/obsidian/obsidian.d.ts:7165

The app instance.

#### Since

0.9.7

#### Inherited from

`Plugin.app`

***

### manifest

> **manifest**: `PluginManifest`

Defined in: node\_modules/obsidian/obsidian.d.ts:7171

The plugin manifest.

#### Since

0.9.7

#### Inherited from

`Plugin.manifest`

***

### settings

> **settings**: `MemPalSettings`

Defined in: src/main.ts:37

The current settings, loaded in [MemPal.onload](#onload).

#### Overrides

`Plugin.settings`

## Methods

### activateHtmlLeaf()

> **activateHtmlLeaf**(): `Promise`\<`MemPalHtmlLeaf`\>

Defined in: src/main.ts:123

*************************

#### Returns

`Promise`\<`MemPalHtmlLeaf`\>

***

### addChild()

> **addChild**\<`T`\>(`component`): `T`

Defined in: node\_modules/obsidian/obsidian.d.ts:2997

Adds a child component, loading it if this component is loaded.

#### Type Parameters

##### T

`T` *extends* `Component`

#### Parameters

##### component

`T`

The component.

#### Returns

`T`

#### Since

0.12.0

#### Inherited from

`Plugin.addChild`

***

### addCommand()

> **addCommand**(`command`): `Command`

Defined in: node\_modules/obsidian/obsidian.d.ts:7227

Register a command globally.
Registered commands will be available from the [Command palette](https://obsidian.md/help/plugins/command-palette).
The command id and name will be automatically prefixed with this plugin's id and name.

#### Parameters

##### command

`Command`

The command.

#### Returns

`Command`

The command, with its ID and name prefixed.

#### Example

```ts
plugin.addCommand({
    id: 'foo',
    name: 'Foo',
});
```

#### Since

0.9.7

#### Inherited from

`Plugin.addCommand`

***

### addRibbonIcon()

> **addRibbonIcon**(`icon`, `title`, `callback`): `HTMLElement`

Defined in: node\_modules/obsidian/obsidian.d.ts:7201

Adds a ribbon icon to the left bar.

#### Parameters

##### icon

`string`

The icon name to be used. See [addIcon](https://docs.obsidian.md/Reference/TypeScript+API/addIcon).

##### title

`string`

The title to be displayed in the tooltip.

##### callback

(`evt`) => `any`

The `click` callback.

#### Returns

`HTMLElement`

The HTMLElement of the ribbon icon.

#### Since

0.9.7

#### Inherited from

`Plugin.addRibbonIcon`

***

### addSettingTab()

> **addSettingTab**(`settingTab`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:7243

Register a settings tab, which allows users to change settings.

#### Parameters

##### settingTab

`PluginSettingTab`

The setting tab.

#### Returns

`void`

#### See

[https://docs.obsidian.md/Plugins/User+interface/Settings#Register+a+settings+tab](https://docs.obsidian.md/Plugins/User+interface/Settings#Register+a+settings+tab).

#### Since

0.9.7

#### Inherited from

`Plugin.addSettingTab`

***

### addStatusBarItem()

> **addStatusBarItem**(): `HTMLElement`

Defined in: node\_modules/obsidian/obsidian.d.ts:7210

Adds a status bar item to the bottom of the app.
Not available on mobile.

#### Returns

`HTMLElement`

The HTMLElement of the status bar item.

#### See

[https://docs.obsidian.md/Plugins/User+interface/Status+bar](https://docs.obsidian.md/Plugins/User+interface/Status+bar).

#### Since

0.9.7

#### Inherited from

`Plugin.addStatusBarItem`

***

### load()

> **load**(): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:2970

Load this component and its children.

#### Returns

`void`

#### Since

0.9.7

#### Inherited from

`Plugin.load`

***

### loadData()

> **loadData**(): `Promise`\<`any`\>

Defined in: node\_modules/obsidian/obsidian.d.ts:7384

Load settings data from disk.
Data is stored in `data.json` in the plugin folder.

#### Returns

`Promise`\<`any`\>

The settings data, or `null` if no data has been saved yet.

#### See

[https://docs.obsidian.md/Plugins/User+interface/Settings](https://docs.obsidian.md/Plugins/User+interface/Settings).

#### Since

0.9.7

#### Inherited from

`Plugin.loadData`

***

### onExternalSettingsChange()?

> `optional` **onExternalSettingsChange**(): `any`

Defined in: node\_modules/obsidian/obsidian.d.ts:7413

Called when the `data.json` file is modified on disk externally from Obsidian.
This usually means that a Sync service or external program has modified
the plugin settings.

Implement this method to reload plugin settings when they have changed externally.

#### Returns

`any`

#### Since

1.5.7

#### Inherited from

`Plugin.onExternalSettingsChange`

***

### onload()

> **onload**(): `Promise`\<`void`\>

Defined in: src/main.ts:45

*****************************************************************

#### Returns

`Promise`\<`void`\>

#### Overrides

`Plugin.onload`

***

### onunload()

> **onunload**(): `void`

Defined in: src/main.ts:138

*****************************************************************

#### Returns

`void`

#### Overrides

`Plugin.onunload`

***

### onUserEnable()

> **onUserEnable**(): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:7402

Perform any initial setup code. The user has explicitly interacted with the plugin,
so it's safe to engage with the user. If your plugin registers a custom view,
you can open it here.

#### Returns

`void`

#### Since

1.7.2

#### Inherited from

`Plugin.onUserEnable`

***

### register()

> **register**(`cb`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:3011

Registers a callback to be called when unloading.

#### Parameters

##### cb

() => `any`

The callback.

#### Returns

`void`

#### Since

0.9.7

#### Inherited from

`Plugin.register`

***

### registerBasesView()

> **registerBasesView**(`viewId`, `registration`): `boolean`

Defined in: node\_modules/obsidian/obsidian.d.ts:7329

Register a Base view handler that can be used to render data from property queries.

#### Parameters

##### viewId

`string`

##### registration

`BasesViewRegistration`

#### Returns

`boolean`

false if bases are not enabled in this vault.

#### Since

1.10.0

#### Inherited from

`Plugin.registerBasesView`

***

### registerCliHandler()

> **registerCliHandler**(`command`, `description`, `flags`, `handler`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:7375

Register a CLI handler to handle a command from the CLI.
Command IDs must be globally unique. Attempting to register a command that is already registered will throw an Error.

Use the format `<plugin-id>` for your default command, and `<plugin-id>:<action>` for sub-commands and actions.

#### Parameters

##### command

`string`

The command ID that will be used. Use alphanumeric characters without spaces.

##### description

`string`

The description text to provide in the help command, and in auto-completion prompts.

##### flags

`CliFlags` \| `null`

Command line flags that can be passed in.

##### handler

`CliHandler`

The callback handler to handle a CLI invocation.

#### Returns

`void`

#### Since

1.12.2

#### Inherited from

`Plugin.registerCliHandler`

***

### registerDomEvent()

#### Call Signature

> **registerDomEvent**\<`K`\>(`el`, `type`, `callback`, `options?`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:3028

Registers a DOM event to be detached when unloading.

##### Type Parameters

###### K

`K` *extends* keyof `WindowEventMap`

##### Parameters

###### el

`Window`

The window.

###### type

`K`

The event type.

###### callback

(`this`, `ev`) => `any`

The listener.

###### options?

`boolean` \| `AddEventListenerOptions`

The `addEventListener` options.

##### Returns

`void`

##### Since

0.14.8

##### Inherited from

`Plugin.registerDomEvent`

#### Call Signature

> **registerDomEvent**\<`K`\>(`el`, `type`, `callback`, `options?`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:3038

Registers a DOM event to be detached when unloading.

##### Type Parameters

###### K

`K` *extends* keyof `DocumentEventMap`

##### Parameters

###### el

`Document`

The document.

###### type

`K`

The event type.

###### callback

(`this`, `ev`) => `any`

The listener.

###### options?

`boolean` \| `AddEventListenerOptions`

The `addEventListener` options.

##### Returns

`void`

##### Since

0.14.8

##### Inherited from

`Plugin.registerDomEvent`

#### Call Signature

> **registerDomEvent**\<`K`\>(`el`, `type`, `callback`, `options?`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:3048

Registers a DOM event to be detached when unloading.

##### Type Parameters

###### K

`K` *extends* keyof `HTMLElementEventMap`

##### Parameters

###### el

`HTMLElement`

The element.

###### type

`K`

The event type.

###### callback

(`this`, `ev`) => `any`

The listener.

###### options?

`boolean` \| `AddEventListenerOptions`

The `addEventListener` options.

##### Returns

`void`

##### Since

0.14.8

##### Inherited from

`Plugin.registerDomEvent`

***

### registerEditorExtension()

> **registerEditorExtension**(`extension`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:7345

Registers a CodeMirror 6 extension.
To reconfigure cm6 extensions for a plugin on the fly, an array should be passed in, and modified dynamically.
Once this array is modified, calling [Workspace.updateOptions](#) will apply the changes.

#### Parameters

##### extension

`Extension`

must be a CodeMirror 6 `Extension`, or an array of Extensions.

#### Returns

`void`

#### Example

```ts
const myViewPlugin = ViewPlugin.fromClass(MyViewPlugin);
const myStateField = StateField.define<DecorationSet>(myStateFieldConfig);
plugin.registerEditorExtension([myViewPlugin, myStateField]);
```

#### Since

0.12.8

#### Inherited from

`Plugin.registerEditorExtension`

***

### registerEditorSuggest()

> **registerEditorSuggest**(`editorSuggest`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:7361

Register an EditorSuggest which can provide live suggestions while the user is typing.

#### Parameters

##### editorSuggest

`EditorSuggest`\<`any`\>

The editor suggest.

#### Returns

`void`

#### Since

0.12.7

#### Inherited from

`Plugin.registerEditorSuggest`

***

### registerEvent()

> **registerEvent**(`eventRef`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:3018

Registers an event to be detached when unloading.

#### Parameters

##### eventRef

`EventRef`

The event reference.

#### Returns

`void`

#### Since

0.9.7

#### Inherited from

`Plugin.registerEvent`

***

### registerExtensions()

> **registerExtensions**(`extensions`, `viewType`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:7280

Register a set of extensions for a view type.

#### Parameters

##### extensions

`string`[]

The file extensions to register, without the leading dot.

##### viewType

`string`

The view type to open these files in.

#### Returns

`void`

#### Since

0.9.7

#### Inherited from

`Plugin.registerExtensions`

***

### registerHoverLinkSource()

> **registerHoverLinkSource**(`id`, `info`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:7272

Registers a view with the 'Page preview' core plugin as an emitter of the 'hover-link' event.

#### Parameters

##### id

`string`

The ID of the hover link source, usually the plugin ID.

##### info

`HoverLinkSource`

How the source is shown in the 'Page preview' plugin settings.

#### Returns

`void`

#### Example

```ts
plugin.registerHoverLinkSource('foo', {
    display: 'bar',
    defaultMod: true,
});
```

#### Since

1.1.0

#### Inherited from

`Plugin.registerHoverLinkSource`

***

### registerInterval()

> **registerInterval**(`id`): `number`

Defined in: node\_modules/obsidian/obsidian.d.ts:3063

Registers an interval (from setInterval) to be cancelled when unloading.
Use [window.setInterval](#) instead of [setInterval](#) to avoid TypeScript confusing between NodeJS vs Browser API.

#### Parameters

##### id

`number`

The interval ID.

#### Returns

`number`

#### Example

```ts
component.registerInterval(window.setInterval(() => {
  console.log('Interval');
}, 1000));
```

#### Since

0.13.8

#### Inherited from

`Plugin.registerInterval`

***

### registerMarkdownCodeBlockProcessor()

> **registerMarkdownCodeBlockProcessor**(`language`, `handler`, `sortOrder?`): `MarkdownPostProcessor`

Defined in: node\_modules/obsidian/obsidian.d.ts:7321

Register a special post processor that handles fenced code given a language and a handler.
This special post processor takes care of removing the `<pre><code>` and create a `<div>` that
will be passed to the handler, and is expected to be filled with custom elements.

#### Parameters

##### language

`string`

The code block language.

##### handler

(`source`, `el`, `ctx`) => `void` \| `Promise`\<`any`\>

Renders the code block, given its source, the element to render into, and the context.

##### sortOrder?

`number`

The sort order.

#### Returns

`MarkdownPostProcessor`

#### See

[https://docs.obsidian.md/Plugins/Editor/Markdown+post+processing#Post-process+Markdown+code+blocks](https://docs.obsidian.md/Plugins/Editor/Markdown+post+processing#Post-process+Markdown+code+blocks).

#### Example

```ts
plugin.registerMarkdownCodeBlockProcessor('foo', (source, el, ctx) => {
    el.createEl('strong');
});
```

#### Since

0.9.7

#### Inherited from

`Plugin.registerMarkdownCodeBlockProcessor`

***

### registerMarkdownPostProcessor()

> **registerMarkdownPostProcessor**(`postProcessor`, `sortOrder?`): `MarkdownPostProcessor`

Defined in: node\_modules/obsidian/obsidian.d.ts:7303

Registers a post processor, to change how the document looks in reading mode.

#### Parameters

##### postProcessor

`MarkdownPostProcessor`

The post processor.

##### sortOrder?

`number`

The sort order.

#### Returns

`MarkdownPostProcessor`

#### See

[https://docs.obsidian.md/Plugins/Editor/Markdown+post+processing](https://docs.obsidian.md/Plugins/Editor/Markdown+post+processing).

#### Example

```ts
plugin.registerMarkdownPostProcessor((el, ctx) => {
    el.createEl('strong');
});
```

#### Since

0.9.7

#### Inherited from

`Plugin.registerMarkdownPostProcessor`

***

### registerObsidianProtocolHandler()

> **registerObsidianProtocolHandler**(`action`, `handler`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:7354

Register a handler for obsidian:// URLs.

#### Parameters

##### action

`string`

the action string. For example, 'open' corresponds to `obsidian://open`.

##### handler

`ObsidianProtocolHandler`

the callback to trigger. A key-value pair that is decoded from the query will be passed in.
                 For example, `obsidian://open?key=value` would generate `{'action': 'open', 'key': 'value'}`.

#### Returns

`void`

#### Since

0.11.0

#### Inherited from

`Plugin.registerObsidianProtocolHandler`

***

### registerPropertyType()

> **registerPropertyType**(`name`, `type`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:7288

Assigns a property type until unload.
If another plugin already registered the property, its type is used until that plugin unloads.

#### Parameters

##### name

`string`

The property name, matched case-insensitively.

##### type

`string`

The ID of a registered property type, such as `text`, `number` or `date`.

#### Returns

`void`

#### Inherited from

`Plugin.registerPropertyType`

***

### registerView()

> **registerView**(`type`, `viewCreator`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:7257

Register a custom view.

#### Parameters

##### type

`string`

The view type.

##### viewCreator

`ViewCreator`

A function that creates the view for a given leaf.

#### Returns

`void`

#### Example

```ts
plugin.registerView('my-view', (leaf) => {
    return new MyView(leaf);
});
```

#### Since

0.9.7

#### Inherited from

`Plugin.registerView`

***

### removeChild()

> **removeChild**\<`T`\>(`component`): `T`

Defined in: node\_modules/obsidian/obsidian.d.ts:3004

Removes a child component, unloading it.

#### Type Parameters

##### T

`T` *extends* `Component`

#### Parameters

##### component

`T`

The component.

#### Returns

`T`

#### Since

0.12.0

#### Inherited from

`Plugin.removeChild`

***

### removeCommand()

> **removeCommand**(`commandId`): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:7235

Manually remove a command from the list of global commands.
This should not be needed unless your plugin registers commands dynamically.

#### Parameters

##### commandId

`string`

The ID you passed to [Plugin.addCommand](#addcommand), without the plugin ID prefix.

#### Returns

`void`

#### Since

1.7.2

#### Inherited from

`Plugin.removeCommand`

***

### saveData()

> **saveData**(`data`): `Promise`\<`void`\>

Defined in: node\_modules/obsidian/obsidian.d.ts:7393

Write settings data to disk.
Data is stored in `data.json` in the plugin folder.

#### Parameters

##### data

`any`

The settings data.

#### Returns

`Promise`\<`void`\>

#### See

[https://docs.obsidian.md/Plugins/User+interface/Settings](https://docs.obsidian.md/Plugins/User+interface/Settings).

#### Since

0.9.7

#### Inherited from

`Plugin.saveData`

***

### unload()

> **unload**(): `void`

Defined in: node\_modules/obsidian/obsidian.d.ts:2983

Unload this component and its children.

#### Returns

`void`

#### Since

0.9.7

#### Inherited from

`Plugin.unload`
