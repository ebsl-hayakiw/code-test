document.addEventListener('DOMContentLoaded', async () => {
    const apiKeyInput = document.getElementById('apiKey');
    const sourceUrlInput = document.getElementById('sourceUrl');
    const fillButton = document.getElementById('fillButton');
    const statusDiv = document.getElementById('status');
    const fieldListDiv = document.getElementById('fieldList');
    
    // 保存されたAPIキーを読み込み
    const result = await chrome.storage.local.get(['geminiApiKey']);
    if (result.geminiApiKey) {
        apiKeyInput.value = result.geminiApiKey;
    }
    
    // 現在のページのフォーム情報を取得
    async function loadFormInfo() {
        try {
            const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
            const response = await chrome.tabs.sendMessage(tab.id, {action: 'getFormInfo'});
            
            if (response.success) {
                const fields = response.fields;
                if (fields.length > 0) {
                    fieldListDiv.innerHTML = fields.map(field => 
                        `<div>• ${field.label || field.name || field.id || 'unnamed'} (${field.type})</div>`
                    ).join('');
                } else {
                    fieldListDiv.innerHTML = 'フォーム項目が見つかりません';
                }
            } else {
                fieldListDiv.innerHTML = 'フォーム情報の取得に失敗しました';
            }
        } catch (error) {
            console.error('Error loading form info:', error);
            fieldListDiv.innerHTML = 'フォーム情報の取得に失敗しました';
        }
    }
    
    // 初期読み込み
    loadFormInfo();
    
    // ステータス更新関数
    function updateStatus(message, type = '') {
        statusDiv.textContent = message;
        statusDiv.className = `status ${type}`;
    }
    
    // データ取得とフォーム入力
    fillButton.addEventListener('click', async () => {
        const apiKey = apiKeyInput.value.trim();
        const sourceUrl = sourceUrlInput.value.trim();
        
        if (!apiKey) {
            updateStatus('APIキーを入力してください', 'error');
            return;
        }
        
        if (!sourceUrl) {
            updateStatus('データ取得元URLを入力してください', 'error');
            return;
        }
        
        try {
            // APIキーを保存
            await chrome.storage.local.set({geminiApiKey: apiKey});
            
            fillButton.disabled = true;
            updateStatus('処理中...', '');
            statusDiv.innerHTML = '<span class="loading"></span>処理中...';
            
            // 現在のタブを取得
            const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
            
            // フォーム情報を取得
            const formResponse = await chrome.tabs.sendMessage(tab.id, {action: 'getFormInfo'});
            
            if (!formResponse.success) {
                throw new Error('フォーム情報の取得に失敗しました');
            }
            
            // データをスクレイピング
            const scrapingResponse = await chrome.tabs.sendMessage(tab.id, {
                action: 'scrapeData',
                url: sourceUrl
            });
            
            if (!scrapingResponse.success) {
                throw new Error('データの取得に失敗しました: ' + scrapingResponse.error);
            }

            console.log(formResponse.fields);
            console.log(scrapingResponse.data);
            
            // AIで入力項目とデータをマッピング
            const mappingResponse = await chrome.tabs.sendMessage(tab.id, {
                action: 'mapDataToForm',
                apiKey: apiKey,
                formFields: formResponse.fields,
                scrapedData: scrapingResponse.data
            });
            
            if (!mappingResponse.success) {
                throw new Error('データマッピングに失敗しました: ' + mappingResponse.error);
            }

            console.log(mappingResponse.mappedData);
            
            // フォームに自動入力
            const fillResponse = await chrome.tabs.sendMessage(tab.id, {
                action: 'fillForm',
                mappedData: mappingResponse.mappedData
            });
            
            if (fillResponse.success) {
                updateStatus(`${fillResponse.filledCount}件の項目を入力しました`, 'success');
            } else {
                throw new Error('フォーム入力に失敗しました');
            }
            
        } catch (error) {
            console.error('Error:', error);
            updateStatus('エラー: ' + error.message, 'error');
        } finally {
            fillButton.disabled = false;
        }
    });
});