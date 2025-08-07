// バックグラウンドスクリプト - 拡張機能のメイン処理
chrome.runtime.onInstalled.addListener(() => {
    console.log('Auto Form Filler extension installed');
});

// タブが更新されたときの処理
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete' && tab.url) {
        // ページが完全に読み込まれた時の処理
        console.log('Page loaded:', tab.url);
    }
});

// 拡張機能アイコンクリック時の処理
chrome.action.onClicked.addListener((tab) => {
    // ポップアップが設定されているのでここは実行されない
    console.log('Extension icon clicked');
});

// メッセージハンドリング（必要に応じて）
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'background_action') {
        // バックグラウンドでの処理が必要な場合
        console.log('Background action received:', request);
        sendResponse({success: true});
    }
});

// ストレージ変更の監視
chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'local') {
        console.log('Storage changed:', changes);
    }
});

// エラーハンドリング
chrome.runtime.onSuspend.addListener(() => {
    console.log('Extension suspended');
});

// 拡張機能の初期化処理
async function initializeExtension() {
    try {
        // 初期設定の確認
        const result = await chrome.storage.local.get(['geminiApiKey']);
        if (!result.geminiApiKey) {
            console.log('API key not found - user needs to set it up');
        }
        
        // 必要に応じて初期設定
        await chrome.storage.local.set({
            extensionVersion: '1.0',
            initialized: true
        });
        
        console.log('Extension initialized successfully');
    } catch (error) {
        console.error('Extension initialization failed:', error);
    }
}

// 初期化実行
initializeExtension();