// コンテンツスクリプト - Webページに注入される
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'getFormInfo') {
        getFormInfo(sendResponse);
        return true; // 非同期レスポンス
    }
    
    if (request.action === 'scrapeData') {
        scrapeData(request.url, sendResponse);
        return true;
    }
    
    if (request.action === 'mapDataToForm') {
        mapDataToForm(request.apiKey, request.formFields, request.scrapedData, sendResponse);
        return true;
    }
    
    if (request.action === 'fillForm') {
        fillForm(request.mappedData, sendResponse);
        return true;
    }
    
    if (request.action === 'readExcelData') {
        readExcelData(request.file, sendResponse);
        return true;
    }
});

// フォーム情報を取得
function getFormInfo(sendResponse) {
    try {
        const formFields = [];
        
        // 入力可能な要素を取得
        const inputs = document.querySelectorAll('input, textarea, select');
        
        inputs.forEach(input => {
            // 隠しフィールドや無効なフィールドをスキップ
            if (input.type === 'hidden' || input.type === 'button' || input.type === 'submit' || input.type === 'file' || input.disabled || input.readOnly) {
                return;
            }
            
            const fieldInfo = {
                id: input.id,
                name: input.name,
                type: input.type || input.tagName.toLowerCase(),
                placeholder: input.placeholder,
                label: getFieldLabel(input),
                value: input.value,
                required: input.required,
                selector: getUniqueSelector(input)
            };
            
            formFields.push(fieldInfo);
        });
        
        sendResponse({success: true, fields: formFields});
    } catch (error) {
        console.error('Error getting form info:', error);
        sendResponse({success: false, error: error.message});
    }
}

// フィールドのラベルを取得
function getFieldLabel(input) {
    // label要素から取得
    if (input.id) {
        const label = document.querySelector(`label[for="${input.id}"]`);
        if (label) return label.textContent.trim();
    }
    
    // 親要素のlabelから取得
    const parentLabel = input.closest('label');
    if (parentLabel) {
        return parentLabel.textContent.replace(input.value || '', '').trim();
    }
    
    // 前の兄弟要素から取得
    let prevElement = input.previousElementSibling;
    while (prevElement) {
        if (prevElement.tagName === 'LABEL' || prevElement.textContent.trim()) {
            return prevElement.textContent.trim();
        }
        prevElement = prevElement.previousElementSibling;
    }

    // テーブル構造対応: td → tr → th をたどる
    const td = input.closest('td');
    if (td) {
        const tr = td.closest('tr');
        if (tr) {
            const th = tr.querySelector('th');
            if (th) {
                return th.textContent.replace(/\s+/g, ' ').trim();
            }
        }
    }
    
    return '';
}

// 要素の一意なセレクタを生成
function getUniqueSelector(element) {
    if (element.id) return `#${element.id}`;
    if (element.name) return `[name="${element.name}"]`;
    
    // より複雑なセレクタ生成
    const path = [];
    let current = element;
    
    while (current && current.nodeType === Node.ELEMENT_NODE) {
        let selector = current.tagName.toLowerCase();
        
        if (current.id) {
            selector += `#${current.id}`;
            path.unshift(selector);
            break;
        }
        
        if (current.className) {
            selector += `.${current.className.split(' ').join('.')}`;
        }
        
        const parent = current.parentNode;
        if (parent) {
            const siblings = Array.from(parent.children);
            const index = siblings.indexOf(current);
            if (index > 0) {
                selector += `:nth-child(${index + 1})`;
            }
        }
        
        path.unshift(selector);
        current = parent;
    }
    
    return path.join(' > ');
}

// データをスクレイピング
async function scrapeData(url, sendResponse) {
    try {
        const response = await fetch(url);
        const html = await response.text();
        
        // 簡単なHTMLパースでテキストコンテンツを抽出
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');
        
        // スクリプト、スタイル、コメントを除去
        const elementsToRemove = doc.querySelectorAll('script, style, noscript, meta, link');
        elementsToRemove.forEach(el => el.remove());
        
        // 構造化データを抽出
        const extractedData = {
            title: doc.title || '',
            headings: Array.from(doc.querySelectorAll('h1, h2, h3, h4, h5, h6')).map(h => h.textContent.trim()),
            paragraphs: Array.from(doc.querySelectorAll('p')).map(p => p.textContent.trim()).filter(text => text.length > 0),
            lists: Array.from(doc.querySelectorAll('ul, ol')).map(list => 
                Array.from(list.querySelectorAll('li')).map(li => li.textContent.trim())
            ).flat(),
            links: Array.from(doc.querySelectorAll('a[href]')).map(a => ({
                text: a.textContent.trim(),
                href: a.href
            })),
            images: Array.from(doc.querySelectorAll('img[alt]')).map(img => ({
                alt: img.alt,
                src: img.src
            })),
            tables: Array.from(doc.querySelectorAll('table')).map(table => {
                const rows = Array.from(table.querySelectorAll('tr'));
                return rows.map(row => 
                    Array.from(row.querySelectorAll('td, th')).map(cell => cell.textContent.trim())
                );
            }),
            bodyText: doc.body.textContent.trim().replace(/[ \t]+/g, ' ')
        };
        
        sendResponse({success: true, data: extractedData});
    } catch (error) {
        console.error('Error scraping data:', error);
        sendResponse({success: false, error: error.message});
    }
}

// AIでデータをフォーム項目にマッピング（※10000文字まで）
async function mapDataToForm(apiKey, formFields, scrapedData, sendResponse) {
    try {
        const prompt = `
あなたは自動フォーム入力アシスタントです。以下のWebページから取得したデータを、フォーム項目に適切にマッピングしてください。

【フォーム項目】
${formFields.map(field => `
- ID: ${field.id || 'なし'}
- Name: ${field.name || 'なし'}
- Type: ${field.type}
- Label: ${field.label || 'なし'}
- Placeholder: ${field.placeholder || 'なし'}
- Selector: ${field.selector}
`).join('\n')}

【スクレイピングデータ】
タイトル: ${scrapedData.title}
見出し: ${scrapedData.headings.join(', ')}
本文: ${scrapedData.bodyText.substring(0, 10000)}...

【指示】
1. 各フォーム項目に適切な値を入力してください
2. データが見つからない場合は空文字を返してください
3. 以下のJSON形式で回答してください：

{
  "mappings": [
    {
      "selector": "フィールドのセレクタ",
      "value": "入力する値",
      "confidence": "信頼度(0-1)"
    }
  ]
}
`;
        // console.log(prompt);

        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                contents: [
                    {
                        parts: [
                            {
                                text: prompt
                            }
                        ]
                    }
                ]
            })
        });
        
        const result = await response.json();

        console.log(result);

        if (!response.ok) {
            throw new Error(`Gemini API error: ${result.error?.message || 'Unknown error'}`);
        }

        const aiResponse = result.candidates[0].content.parts[0].text;

        // JSONを抽出
        const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            throw new Error('AI response format error');
        }

        const mappedData = JSON.parse(jsonMatch[0]);

        sendResponse({success: true, mappedData: mappedData.mappings});
    } catch (error) {
        console.error('Error mapping data:', error);
        sendResponse({success: false, error: error.message});
    }
}

// フォームに自動入力
function fillForm(mappedData, sendResponse) {
    try {
        let filledCount = 0;
        
        mappedData.forEach(mapping => {
            if (mapping.value && mapping.confidence > 0.5) {
                const element = document.querySelector(mapping.selector);
                if (element) {
                    // 値を設定
                    element.value = mapping.value;
                    
                    // イベントを発火（React等のフレームワーク対応）
                    element.dispatchEvent(new Event('input', { bubbles: true }));
                    element.dispatchEvent(new Event('change', { bubbles: true }));
                    
                    filledCount++;
                }
            }
        });
        
        sendResponse({success: true, filledCount});
    } catch (error) {
        console.error('Error filling form:', error);
        sendResponse({success: false, error: error.message});
    }
}

// SheetJSライブラリを動的に読み込む
async function loadSheetJS() {
    return new Promise((resolve, reject) => {
        if (window.XLSX) {
            resolve();
            return;
        }
        
        const script = document.createElement('script');
        script.src = 'https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js';
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('SheetJSの読み込みに失敗しました'));
        document.head.appendChild(script);
    });
}

// Excelファイルからデータを読み取り
async function readExcelData(file, sendResponse) {
    try {
        await loadSheetJS();
        
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                
                // 最初のシートを取得
                const firstSheetName = workbook.SheetNames[0];
                const worksheet = workbook.Sheets[firstSheetName];
                
                // JSONに変換
                const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
                
                // データを整理
                const extractedData = {
                    title: file.name,
                    sheetName: firstSheetName,
                    headers: jsonData.length > 0 ? jsonData[0] : [],
                    rows: jsonData.slice(1),
                    data: jsonData,
                    bodyText: jsonData.map(row => row.join(' ')).join(' ')
                };
                
                // フォーマットをWebスクレイピングと同じ形式に合わせる
                const formattedData = {
                    title: extractedData.title,
                    headings: [extractedData.sheetName],
                    paragraphs: extractedData.rows.map(row => row.join(' - ')).filter(text => text.trim()),
                    lists: extractedData.rows.flat().filter(cell => cell && cell.toString().trim()),
                    links: [],
                    images: [],
                    tables: [extractedData.data],
                    bodyText: extractedData.bodyText
                };
                
                sendResponse({success: true, data: formattedData});
            } catch (error) {
                console.error('Excel parsing error:', error);
                sendResponse({success: false, error: 'Excelファイルの解析に失敗しました: ' + error.message});
            }
        };
        
        reader.onerror = () => {
            sendResponse({success: false, error: 'ファイルの読み取りに失敗しました'});
        };
        
        reader.readAsArrayBuffer(file);
    } catch (error) {
        console.error('Error reading Excel data:', error);
        sendResponse({success: false, error: error.message});
    }
}