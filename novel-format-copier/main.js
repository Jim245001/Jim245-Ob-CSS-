const { Plugin, PluginSettingTab, Setting, Notice, Menu, MarkdownView } = require('obsidian');

const DEFAULT_SETTINGS = {
  indentString: '\u3000\u3000', // 預設兩個全形空白
  addIndent: true,              // 除了標題外加上兩格空白
  addBlankLine: true,           // 每段／句之間加上一格空行
  useZeroWidthSpace: false,     // 空行是否使用 U+200B
  stripFrontmatter: true,       // 自動移除 YAML Frontmatter
  stripHeadingHashes: false     // 是否一併移除標題的 # 符號
};

class NovelFormatCopierPlugin extends Plugin {
  async onload() {
    await this.loadSettings();

    // 左側功能欄圖示：點擊彈出多格式選單
    this.addRibbonIcon('clipboard-copy', '小說格式一鍵複製', (evt) => {
      const menu = new Menu();

      menu.addItem((item) =>
        item
          .setTitle('依目前設定複製（自訂規則）')
          .setIcon('sliders')
          .onClick(() => this.copyFormatted(this.settings, '自訂規則'))
      );

      menu.addSeparator();

      for (const preset of this.getPresets()) {
        menu.addItem((item) =>
          item
            .setTitle(preset.name)
            .setIcon('copy')
            .onClick(() =>
              this.copyFormatted(
                { ...this.settings, ...preset.overrides },
                preset.name
              )
            )
        );
      }

      menu.showAtMouseEvent(evt);
    });

    // 指令面板：自訂規則
    this.addCommand({
      id: 'copy-novel-custom',
      name: '複製：依目前設定（自訂規則）',
      callback: () => this.copyFormatted(this.settings, '自訂規則')
    });

    // 指令面板：各常用預設格式（可個別綁定快捷鍵）
    for (const preset of this.getPresets()) {
      this.addCommand({
        id: preset.id,
        name: `複製：${preset.name}`,
        callback: () =>
          this.copyFormatted(
            { ...this.settings, ...preset.overrides },
            preset.name
          )
      });
    }

    this.addSettingTab(new NovelFormatSettingTab(this.app, this));
  }

  getPresets() {
    return [
      {
        id: 'copy-preset-indent-blank',
        name: '兩格空白 ＋ 一般空行',
        overrides: { addIndent: true, addBlankLine: true, useZeroWidthSpace: false }
      },
      {
        id: 'copy-preset-indent-zwsp',
        name: '兩格空白 ＋ U+200B 空行',
        overrides: { addIndent: true, addBlankLine: true, useZeroWidthSpace: true }
      },
      {
        id: 'copy-preset-indent-only',
        name: '僅兩格空白（不額外加空行）',
        overrides: { addIndent: true, addBlankLine: false, useZeroWidthSpace: false }
      },
      {
        id: 'copy-preset-plain-blank',
        name: '無縮排 ＋ 一般空行',
        overrides: { addIndent: false, addBlankLine: true, useZeroWidthSpace: false }
      },
      {
        id: 'copy-preset-plain-zwsp',
        name: '無縮排 ＋ U+200B 空行',
        overrides: { addIndent: false, addBlankLine: true, useZeroWidthSpace: true }
      }
    ];
  }

  formatText(rawText, opts) {
    let text = rawText.replace(/\r\n/g, '\n');

    // 移除開頭 YAML Frontmatter
    if (opts.stripFrontmatter) {
      text = text.replace(/^---[ \t]*\n(?:[\s\S]*?\n)?---[ \t]*(?:\n|$)/, '');
    }

    const rawLines = text.split('\n');
    const formattedLines = [];

    for (const line of rawLines) {
      // 清除行首尾原有空白與殘留的 U+200B，避免重複縮排
      const cleaned = line.replace(/^[\s\u3000\u200B]+|[\s\u3000\u200B]+$/g, '');

      if (cleaned === '') {
        // 若未開啟「強制每句間加空行」，則保留原本空行
        if (!opts.addBlankLine) {
          formattedLines.push(opts.useZeroWidthSpace ? '\u200B' : '');
        }
        continue;
      }

      const isHeading = /^#{1,6}\s+/.test(cleaned);
      const isHr = /^(?:[-*_]\s*){3,}$/.test(cleaned);

      if (isHeading) {
        const headingText = opts.stripHeadingHashes
          ? cleaned.replace(/^#{1,6}\s+/, '')
          : cleaned;
        formattedLines.push(headingText);
      } else if (isHr) {
        formattedLines.push(cleaned);
      } else {
        const prefix = opts.addIndent ? opts.indentString : '';
        formattedLines.push(prefix + cleaned);
      }
    }

    if (opts.addBlankLine) {
      const separator = opts.useZeroWidthSpace ? '\n\u200B\n' : '\n\n';
      return formattedLines.join(separator);
    }

    // 保留原空行模式時，修剪文章最開頭與最結尾的多餘空行
    return formattedLines
      .join('\n')
      .replace(/^(?:\u200B?\n)+|(?:\n\u200B?)+$/g, '');
  }

  async copyFormatted(opts, label) {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view) {
      new Notice('請先開啟一篇 Markdown 筆記');
      return;
    }

    const editor = view.editor;
    const selection = editor ? editor.getSelection() : '';
    const sourceText = selection || (editor ? editor.getValue() : view.data);
    const result = this.formatText(sourceText, opts);

    try {
      await navigator.clipboard.writeText(result);
      const scope = selection ? '選取範圍' : '全文';
      new Notice(`已複製（${scope}）：${label}`);
    } catch (err) {
      console.error('Novel Format Copier 複製失敗：', err);
      new Notice('複製失敗，請檢查剪貼簿權限');
    }
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}

class NovelFormatSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl('h2', { text: '小說格式一鍵複製設定' });

    new Setting(containerEl)
      .setName('首行空白字元類型')
      .setDesc('決定「兩格空白」要使用全形或半形空白（套用於所有預設與自訂格式）')
      .addDropdown((drop) =>
        drop
          .addOption('\u3000\u3000', '全形空白兩格（　　）')
          .addOption('  ', '半形空白兩格')
          .addOption('    ', '半形空白四格')
          .setValue(this.plugin.settings.indentString)
          .onChange(async (value) => {
            this.plugin.settings.indentString = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('自訂規則：開頭加兩格空白')
      .setDesc('除了 Markdown 標題與分隔線之外，其餘語句開頭自動加上空白')
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.addIndent)
          .onChange(async (value) => {
            this.plugin.settings.addIndent = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('自訂規則：每句之間加上一格空行')
      .setDesc('在每一段／每一行之間統一插入一格空行')
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.addBlankLine)
          .onChange(async (value) => {
            this.plugin.settings.addBlankLine = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('自訂規則：空行使用 U+200B')
      .setDesc('在每個空行填入零寬空白字元，防止社群平台自動合併空行')
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.useZeroWidthSpace)
          .onChange(async (value) => {
            this.plugin.settings.useZeroWidthSpace = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('自動移除 YAML 屬性區')
      .setDesc('複製時略過筆記最開頭以 --- 包住的屬性區塊')
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.stripFrontmatter)
          .onChange(async (value) => {
            this.plugin.settings.stripFrontmatter = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('移除 Markdown 標題的 # 符號')
      .setDesc('開啟後，「## 第一章」會輸出為「第一章」（同樣不縮排）')
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.stripHeadingHashes)
          .onChange(async (value) => {
            this.plugin.settings.stripHeadingHashes = value;
            await this.plugin.saveSettings();
          })
      );
  }
}

module.exports = NovelFormatCopierPlugin;
