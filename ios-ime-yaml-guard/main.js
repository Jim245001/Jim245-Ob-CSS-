'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

const { Plugin, Platform } = require('obsidian');
const { EditorState } = require('@codemirror/state');
const { EditorView } = require('@codemirror/view');

/**
 * 計算文件頂部 YAML Frontmatter 的結束字元位置（若無則回傳 -1）
 * @param {string} docText
 * @returns {number}
 */
function getYamlEndOffset(docText) {
	if (!docText.startsWith('---\n') && !docText.startsWith('---\r\n')) {
		return -1;
	}
	const match = docText.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
	return match ? match[0].length : -1;
}

/**
 * 防禦 1：交易過濾器
 * 當游標位於 YAML 區塊之後，阻擋任何來自輸入法異常偏移到 YAML 範圍內的修改
 */
const yamlGuardFilter = EditorState.transactionFilter.of((tr) => {
	if (!tr.docChanged) return tr;
	if (!tr.isUserEvent('input')) return tr;

	const docText = tr.startState.doc.toString();
	const yamlEnd = getYamlEndOffset(docText);
	if (yamlEnd === -1) return tr;

	const mainSel = tr.startState.selection.main;
	if (mainSel.from >= yamlEnd) {
		let touchesYaml = false;
		tr.changes.iterChangedRanges((fromA) => {
			if (fromA < yamlEnd) {
				touchesYaml = true;
			}
		});
		if (touchesYaml) {
			return [];
		}
	}
	return tr;
});

/**
 * 防禦 2：攔截換行輸入
 * 繞過 iOS WebKit 原生 DOM 換行，改由 CodeMirror 6 直接插入換行符
 */
const iosEnterHandler = EditorView.domEventHandlers({
	beforeinput(event, view) {
		if (
			event.inputType === 'insertParagraph' ||
			event.inputType === 'insertLineBreak'
		) {
			// 若焦點本來就在屬性欄 UI 內，不進行攔截
			const target = event.target;
			const el = target instanceof Element ? target : (target && target.parentElement);
			if (el && el.closest('.metadata-container')) {
				return false;
			}

			event.preventDefault();
			const tr = view.state.replaceSelection('\n');
			view.dispatch(tr, { scrollIntoView: true });
			return true;
		}
		return false;
	}
});

class IosImeYamlGuardPlugin extends Plugin {
	async onload() {
		// 僅在 iOS App 上啟用，不影響桌面版操作
		if (!Platform.isIosApp) return;

		this.registerEditorExtension([
			yamlGuardFilter,
			iosEnterHandler
		]);
	}
}

exports.default = IosImeYamlGuardPlugin;
