<!DOCTYPE html>
<html lang="ja">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Note記事用画像ジェネレーター (高度版)</title>
    <!-- Tailwind CSSをロード -->
    <script src="https://cdn.tailwindcss.com"></script>
    <style>
        /* フォントとカラーの定義 */
        body { font-family: 'M PLUS Rounded 1c', sans-serif; background-color: #f8f9fa; }
        :root {
            --primary: #1a4a7c; /* メインカラー (Noteの青) */
            --accent: #e67e22; /* アクセントカラー (オレンジ系) */
        }
        .text-primary { color: var(--primary); }
        .bg-primary { background-color: var(--primary); }
        .bg-accent { background-color: var(--accent); }
        .hover-primary:hover { background-color: #163d66; }
        .container { max-width: 1200px; }
        .spinner { border-top-color: #fff; }
        
        /* 画像コンテナスタイル */
        .image-result {
            position: relative;
            width: 100%;
            /* 初期値: 16:9 (56.25%)。JSで動的に変更されます */
            padding-top: 56.25%; 
            min-height: 0; 
            background-color: #e5e7eb; 
            border-radius: 0.5rem;
            margin-top: 1rem;
            overflow: hidden;
            transition: padding-top 0.3s ease; /* スムーズなサイズ変更 */
        }
        .image-result img {
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            object-fit: contain; 
            border-radius: 0.5rem;
        }
    </style>
    <!-- M PLUS Rounded 1cフォントをロード -->
    <link href="https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@700&display=swap" rel="stylesheet">
</head>
<body class="p-4 md:p-8">

    <div class="container mx-auto">
        <!-- ヘッダーセクション -->
        <h1 class="text-3xl font-extrabold text-primary mb-2">Note 記事画像コンセプト & サイズ選択ツール</h1>
        <p class="text-gray-600 mb-8">記事のテーマを入力し、AIが提案する複数のコンセプトから最適なものを選んで画像を生成します。</p>

        <!-- 1. テーマ入力エリア -->
        <div class="bg-white p-6 rounded-xl shadow-lg border border-gray-200 mb-8">
            <h2 class="text-xl font-bold text-accent mb-3">1. 記事のテーマを入力</h2>
            <textarea id="article-concept" rows="3" class="w-full p-3 border border-gray-300 rounded-lg focus:ring-primary focus:border-primary transition-colors" placeholder="例: 中小企業のDX推進におけるAI活用のロードマップ"></textarea>
            <button id="generate-prompts-button"
                class="mt-4 w-full md:w-auto bg-primary text-white font-bold py-3 px-6 rounded-lg hover-primary transition-colors duration-200 shadow-md flex items-center justify-center"
                onclick="generatePromptsAndSizes()"
            >
                <span id="prompt-button-text">画像コンセプトを提案する</span>
            </button>
        </div>

        <!-- 2. 画像生成カードリスト (動的コンテンツ) -->
        <div id="image-list-container">
            <h2 id="suggestion-title" class="text-2xl font-bold text-primary mb-4 hidden">2. AI提案コンセプトとサイズ選択</h2>
            <div id="image-list" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                <!-- AIが生成したプロンプトカードがここに動的に挿入されます -->
            </div>
        </div>

        <!-- カスタムメッセージボックス -->
        <div id="custom-message" class="fixed bottom-5 left-1/2 transform -translate-x-1/2 bg-red-600 text-white px-6 py-3 rounded-lg shadow-xl hidden transition-all duration-300 z-50"></div>
    </div>

    <script>
        // API設定
        const textApiKey = ""; 
        const imageApiKey = ""; 
        const textApiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${textApiKey}`;
        const imageApiUrl = `https://generativelanguage.googleapis.com/v1beta/models/imagen-4.0-generate-001:predict?key=${imageApiKey}`;

        const messageBox = document.getElementById('custom-message');
        const listContainer = document.getElementById('image-list');
        const suggestionTitle = document.getElementById('suggestion-title');
        const generateButton = document.getElementById('generate-prompts-button');

        // プロンプトを保存するオブジェクト (HTML属性に直接埋め込むとエラーになるため)
        const promptStore = {};

        // Imagenモデルの最大サイズ制限
        const MAX_W = 1792;
        const MAX_H = 1024;

        /**
         * 選択された比率に基づき、モデルの最大サイズ内でピクセル解像度を計算する
         * Note: 極端な横長の場合、APIリクエスト用には16:9を返し、クロップ用のフラグを立てる
         */
        function calculateImageConfig(ratioW, ratioH) {
            const targetRatio = ratioW / ratioH;
            
            // APIにリクエストする基本サイズを計算
            let apiWidth, apiHeight;
            let needsCrop = false;

            // アスペクト比が2.0を超える（16:8以上）の超横長の場合
            // モデルが正方形にフォールバックするのを防ぐため、強制的に16:9 (1.77) で生成してからクロップする
            if (targetRatio > 1.8) {
                needsCrop = true;
                // 16:9 の最大サイズを使用
                apiWidth = 1792;
                apiHeight = 1008; 
            } else {
                // 通常の比率計算
                const maxRatio = MAX_W / MAX_H;
                if (targetRatio > maxRatio) {
                    apiWidth = MAX_W;
                    apiHeight = Math.round(apiWidth / targetRatio);
                } else {
                    apiHeight = MAX_H;
                    apiWidth = Math.round(apiHeight * targetRatio);
                }
            }

            // 偶数補正
            apiWidth = apiWidth % 2 !== 0 ? apiWidth + 1 : apiWidth;
            apiHeight = apiHeight % 2 !== 0 ? apiHeight + 1 : apiHeight;
            
            // 最終目標サイズ（クロップ後）の計算
            // クロップが必要な場合は、幅をAPI幅に合わせて、高さを比率から逆算
            const finalWidth = apiWidth;
            const finalHeight = needsCrop ? Math.round(apiWidth / targetRatio) : apiHeight;

            return { 
                apiWidth, 
                apiHeight, 
                finalWidth, 
                finalHeight, 
                needsCrop 
            };
        }
        
        // 画像比率定義
        const imageRatios = [
            // 16:6 -> APIには16:9 (1792x1008) を要求し、後で 1792x672 にクロップする
            { name: 'Noteヘッダー (推奨 - 超横長)', ratio_w: 16, ratio_h: 6, id: 'header_wide', description: 'Note記事のトップ画像に最適な比率 (16:6)。', ...calculateImageConfig(16, 6) },
            // 20:5 -> APIには16:9 を要求し、後でクロップ
            { name: '超々横長 (4:1)', ratio_w: 20, ratio_h: 5, id: 'super_wide', description: '最大限の横幅を追求した比率 (20:5)。', ...calculateImageConfig(20, 5) },
            // 以下は通常生成
            { name: 'ワイドスクリーン (16:9)', ratio_w: 16, ratio_h: 9, id: 'widescreen', description: '動画や一般的なWebバナーで使われる比率。', ...calculateImageConfig(16, 9) },
            { name: '標準的な横長 (4:3)', ratio_w: 4, ratio_h: 3, id: 'standard', description: '昔ながらの写真や記事で使われる比率。', ...calculateImageConfig(4, 3) },
            { name: '正方形 (1:1)', ratio_w: 1, ratio_h: 1, id: 'square', description: 'SNS投稿やサムネイルに適した比率。', ...calculateImageConfig(1, 1) },
        ];

        function showMessage(message, isError = false) {
            messageBox.textContent = message;
            messageBox.className = `fixed bottom-5 left-1/2 transform -translate-x-1/2 px-6 py-3 rounded-lg shadow-xl transition-all duration-300 ${isError ? 'bg-red-600' : 'bg-green-600'} visible text-white z-50`;
            messageBox.style.display = 'block';
            setTimeout(() => { messageBox.style.display = 'none'; }, 5000);
        }

        async function fetchWithRetry(url, options, maxRetries = 5) {
            for (let i = 0; i < maxRetries; i++) {
                try {
                    const response = await fetch(url, options);
                    if (response.status === 429 && i < maxRetries - 1) {
                        const delay = Math.pow(2, i) * 1000 + Math.random() * 1000;
                        await new Promise(resolve => setTimeout(resolve, delay));
                        continue;
                    }
                    if (!response.ok) {
                        const errorData = await response.json();
                        throw new Error(`API Error: ${response.status} - ${errorData.error?.message || 'Unknown error'}`);
                    }
                    return response;
                } catch (error) {
                    if (i === maxRetries - 1) throw error;
                }
            }
        }

        async function generatePromptsAndSizes() {
            const userConcept = document.getElementById('article-concept').value.trim();
            if (!userConcept) {
                showMessage('記事のテーマを入力してください。', true);
                return;
            }

            generateButton.disabled = true;
            generateButton.innerHTML = `<svg class="animate-spin -ml-1 mr-3 h-5 w-5 text-white inline-block" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>コンセプト生成中...`;
            listContainer.innerHTML = `<p class="text-center text-gray-500 py-10">AIが記事コンセプトを考案中です...</p>`;
            suggestionTitle.classList.add('hidden');

            const systemPrompt = "あなたは、ブログや記事のヘッダー画像を生成するための画像プロンプト生成アシスタントです。ユーザーのテーマに基づき、3つの異なる画像プロンプト（英語）を提案してください。各プロンプトには日本語の説明（description）とスタイル（style）を含めてください。";
            const userQuery = `記事のテーマ: ${userConcept}`;

            const payload = {
                contents: [{ parts: [{ text: userQuery }] }],
                systemInstruction: { parts: [{ text: systemPrompt }] },
                generationConfig: {
                    responseMimeType: "application/json",
                    responseSchema: {
                        type: "ARRAY",
                        items: {
                            type: "OBJECT",
                            properties: {
                                "id": { "type": "STRING" },
                                "description": { "type": "STRING" },
                                "prompt": { "type": "STRING" },
                                "style": { "type": "STRING" }
                            },
                            "propertyOrdering": ["id", "description", "prompt", "style"]
                        }
                    }
                }
            };

            try {
                const response = await fetchWithRetry(textApiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
                const result = await response.json();
                const jsonText = result.candidates?.[0]?.content?.parts?.[0]?.text;
                if (jsonText) {
                    const concepts = JSON.parse(jsonText);
                    renderPromptCards(concepts);
                    showMessage('3つの画像コンセプトが提案されました。', false);
                } else {
                    throw new Error('コンセプト生成失敗');
                }
            } catch (error) {
                listContainer.innerHTML = `<p class="text-center text-red-500 py-10">エラー: ${error.message}</p>`;
                showMessage('エラーが発生しました。', true);
            } finally {
                generateButton.disabled = false;
                generateButton.innerHTML = `<span id="prompt-button-text">画像コンセプトを提案する</span>`;
            }
        }

        function renderPromptCards(concepts) {
            listContainer.innerHTML = '';
            suggestionTitle.classList.remove('hidden');

            concepts.forEach((concept, index) => {
                const cardId = `card-${concept.id || index}`;
                const card = document.createElement('div');
                card.id = cardId;
                card.className = 'bg-white p-6 rounded-xl shadow-lg border border-gray-200 flex flex-col';
                
                // プロンプトをStoreに保存 (HTML属性のエラー回避)
                promptStore[cardId] = concept.prompt;

                const sizeOptionsHtml = imageRatios.map(ratio => 
                    `<option 
                        value="${ratio.ratio_w}:${ratio.ratio_h}" 
                        data-api-width="${ratio.apiWidth}" 
                        data-api-height="${ratio.apiHeight}"
                        data-final-width="${ratio.finalWidth}"
                        data-final-height="${ratio.finalHeight}"
                        data-needs-crop="${ratio.needsCrop}"
                    >
                        ${ratio.name} (${ratio.finalWidth}x${ratio.finalHeight}px)
                    </option>`
                ).join('');

                card.innerHTML = `
                    <h2 class="text-xl font-bold mb-2 text-accent">コンセプト ${index + 1}: ${concept.description}</h2>
                    <p class="text-sm text-gray-500 mb-4">スタイル: ${concept.style}</p>
                    <div class="p-3 bg-gray-50 rounded-lg text-sm italic border border-gray-200 mb-4 overflow-x-auto">
                        <strong class="text-primary">プロンプト:</strong> ${concept.prompt}
                    </div>
                    <div class="mb-4">
                        <label class="block text-sm font-medium text-gray-700 mb-1">画像の比率を選択</label>
                        <select id="size-select-${cardId}" class="w-full p-2 border border-gray-300 rounded-lg focus:ring-accent focus:border-accent" onchange="updateImageContainerRatio('${cardId}')">
                            ${sizeOptionsHtml}
                        </select>
                        <p id="info-${cardId}" class="text-xs text-gray-500 mt-1">※超横長サイズは自動トリミング処理されます。</p>
                    </div>
                    <div class="flex-grow flex flex-col justify-end">
                        <button class="w-full bg-primary text-white font-bold py-3 rounded-lg hover-primary transition-colors shadow-md" onclick="callImageGenerationAPI('${cardId}')">画像を生成する</button>
                        <div class="image-result" id="image-result-${cardId}"></div>
                    </div>
                `;
                listContainer.appendChild(card);
                updateImageContainerRatio(cardId);
            });
        }
        
        function updateImageContainerRatio(cardId) {
            const sizeSelect = document.getElementById(`size-select-${cardId}`);
            const resultDiv = document.getElementById(`image-result-${cardId}`);
            if (!sizeSelect || !resultDiv) return;

            const selectedOption = sizeSelect.options[sizeSelect.selectedIndex];
            const finalW = parseInt(selectedOption.getAttribute('data-final-width'));
            const finalH = parseInt(selectedOption.getAttribute('data-final-height'));

            // コンテナの比率を表示用に更新 (padding-topハック)
            const paddingTop = (finalH / finalW) * 100;
            resultDiv.style.paddingTop = `${paddingTop}%`;
        }

        /**
         * 画像のクロップ処理を行う関数
         */
        function cropImage(base64Data, targetWidth, targetHeight) {
            return new Promise((resolve, reject) => {
                const img = new Image();
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    canvas.width = targetWidth;
                    canvas.height = targetHeight;
                    const ctx = canvas.getContext('2d');
                    
                    // 中央を切り抜く計算
                    // ソース画像の中心から、ターゲットサイズの矩形を切り出す
                    const srcX = (img.width - targetWidth) / 2;
                    const srcY = (img.height - targetHeight) / 2;

                    // drawImage(image, sx, sy, sWidth, sHeight, dx, dy, dWidth, dHeight)
                    ctx.drawImage(img, srcX, srcY, targetWidth, targetHeight, 0, 0, targetWidth, targetHeight);
                    
                    resolve(canvas.toDataURL('image/jpeg', 0.95));
                };
                img.onerror = reject;
                img.src = `data:image/jpeg;base64,${base64Data}`;
            });
        }

        async function callImageGenerationAPI(elementId) {
            const outputElement = document.getElementById(elementId);
            const button = outputElement.querySelector('button');
            const resultDiv = document.getElementById(`image-result-${elementId}`);
            const sizeSelect = outputElement.querySelector('select');
            
            // Storeからプロンプトを取得
            const prompt = promptStore[elementId];
            if (!prompt) {
                alert("プロンプトが見つかりませんでした。");
                return;
            }

            const selectedOption = sizeSelect.options[sizeSelect.selectedIndex];
            const ratioValue = selectedOption.value; 
            const apiWidth = parseInt(selectedOption.getAttribute('data-api-width'));
            const apiHeight = parseInt(selectedOption.getAttribute('data-api-height'));
            const finalWidth = parseInt(selectedOption.getAttribute('data-final-width'));
            const finalHeight = parseInt(selectedOption.getAttribute('data-final-height'));
            const needsCrop = selectedOption.getAttribute('data-needs-crop') === 'true';

            button.disabled = true;
            button.innerHTML = `<svg class="animate-spin -ml-1 mr-3 h-5 w-5 text-white inline-block" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>生成中...`;
            resultDiv.innerHTML = `<p class="text-gray-500 mt-4 text-center absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2">AI生成中...</p>`;

            const payload = {
                instances: [{ prompt: prompt }],
                parameters: { sampleCount: 1, outputMimeType: 'image/jpeg', width: apiWidth, height: apiHeight }
            };

            try {
                const response = await fetchWithRetry(imageApiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
                const result = await response.json();
                const base64Data = result?.predictions?.[0]?.bytesBase64Encoded;

                if (base64Data) {
                    let finalImageUrl = `data:image/jpeg;base64,${base64Data}`;
                    let processedMessage = "";

                    // 自動クロップが必要な場合
                    if (needsCrop) {
                         resultDiv.innerHTML = `<p class="text-gray-500 mt-4 text-center absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2">サイズ調整中...</p>`;
                         try {
                             finalImageUrl = await cropImage(base64Data, finalWidth, finalHeight);
                             processedMessage = "<span class='bg-blue-100 text-blue-800 px-1 rounded ml-2'>自動整形済</span>";
                         } catch (e) {
                             console.error("Crop failed", e);
                         }
                    }

                    const img = document.createElement('img');
                    img.src = finalImageUrl;
                    img.alt = "AI生成画像";
                    
                    img.onload = () => {
                        const actualSize = `${img.naturalWidth}x${img.naturalHeight}px`;
                        const targetSize = `${finalWidth}x${finalHeight}px`;
                        
                        let msgClass = "text-gray-600";
                        if (img.naturalWidth !== finalWidth || img.naturalHeight !== finalHeight) {
                            msgClass = "text-red-600 font-bold"; // 失敗時
                        }

                        resultDiv.innerHTML = '';
                        resultDiv.appendChild(img);
                        const messageP = document.createElement('p');
                        messageP.className = `text-xs ${msgClass} mt-2 text-center absolute bottom-0 w-full bg-white/90 p-1 backdrop-blur-sm rounded-b-lg shadow-sm`;
                        messageP.innerHTML = `サイズ: ${actualSize} ${processedMessage} (右クリック保存可)`;
                        resultDiv.appendChild(messageP);
                    };
                    showMessage('画像を正常に生成しました。', false);
                } else {
                    throw new Error("No image data");
                }
            } catch (error) {
                console.error("Image generation failed:", error);
                resultDiv.innerHTML = `<p class="text-red-500 text-center absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2">エラー発生</p>`;
                showMessage('生成に失敗しました。', true);
            } finally {
                button.disabled = false;
                button.innerHTML = '画像を生成する';
            }
        }
        
        window.generatePromptsAndSizes = generatePromptsAndSizes;
        window.callImageGenerationAPI = callImageGenerationAPI;
        window.updateImageContainerRatio = updateImageContainerRatio;
    </script>
</body>
</html>
