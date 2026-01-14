// 在 Eurocrypt 页面添加浮动按钮和进度显示
function addDownloadButton() {
    // 检查是否已存在容器
    if (document.getElementById('eurocrypt-downloader-container')) {
      return;
    }
    
    // 创建按钮容器
    const container = document.createElement('div');
    container.id = 'eurocrypt-downloader-container';
    container.style.position = 'fixed';
    container.style.bottom = '20px';
    container.style.right = '20px';
    container.style.zIndex = '9999';
    container.style.fontFamily = 'Arial, sans-serif';
    
    // 创建进度显示区域
    const progressDiv = document.createElement('div');
    progressDiv.id = 'download-progress';
    progressDiv.style.display = 'none';
    progressDiv.style.marginBottom = '10px';
    progressDiv.style.padding = '10px';
    progressDiv.style.backgroundColor = 'white';
    progressDiv.style.borderRadius = '4px';
    progressDiv.style.boxShadow = '0 2px 6px rgba(0,0,0,0.3)';
    progressDiv.style.minWidth = '250px';
    progressDiv.style.fontSize = '14px';
    
    const progressBar = document.createElement('div');
    progressBar.style.width = '100%';
    progressBar.style.height = '20px';
    progressBar.style.backgroundColor = '#e0e0e0';
    progressBar.style.borderRadius = '10px';
    progressBar.style.overflow = 'hidden';
    progressBar.style.marginBottom = '8px';
    
    const progressFill = document.createElement('div');
    progressFill.id = 'progress-fill';
    progressFill.style.height = '100%';
    progressFill.style.width = '0%';
    progressFill.style.backgroundColor = '#4285f4';
    progressFill.style.transition = 'width 0.3s';
    progressBar.appendChild(progressFill);
    
    const progressText = document.createElement('div');
    progressText.id = 'progress-text';
    progressText.style.textAlign = 'center';
    progressText.style.color = '#333';
    progressText.style.fontSize = '12px';
    
    progressDiv.appendChild(progressBar);
    progressDiv.appendChild(progressText);
    
    // 创建按钮
    const button = document.createElement('button');
    button.id = 'download-all-papers-btn';
    button.textContent = '📥 下载所有论文';
    button.style.padding = '12px 24px';
    button.style.backgroundColor = '#4285f4';
    button.style.color = 'white';
    button.style.border = 'none';
    button.style.borderRadius = '4px';
    button.style.fontSize = '16px';
    button.style.cursor = 'pointer';
    button.style.boxShadow = '0 2px 6px rgba(0,0,0,0.3)';
    button.style.width = '100%';
    button.style.transition = 'all 0.2s';
    
    // 按钮悬停效果
    button.onmouseenter = () => {
      if (!button.disabled) {
        button.style.backgroundColor = '#3367d6';
        button.style.transform = 'scale(1.05)';
      }
    };
    
    button.onmouseleave = () => {
      if (!button.disabled) {
        button.style.backgroundColor = '#4285f4';
        button.style.transform = 'scale(1)';
      }
    };
    
    // 按钮点击事件
    button.addEventListener('click', () => {
      console.log('下载按钮被点击');
      
      // 获取所有论文标题（尝试多种选择器）
      let paperTitles = [];
      
      // 尝试 h5.paperTitle
      const paperTitleElements = document.querySelectorAll('h5.paperTitle');
      console.log(`找到 ${paperTitleElements.length} 个 h5.paperTitle 元素`);
      
      paperTitles = Array.from(paperTitleElements)
        .map(h5 => h5.textContent.trim())
        .filter(title => title.length > 10);
      
      // 如果没找到，尝试其他选择器
      if (paperTitles.length === 0) {
        console.log('尝试其他选择器...');
        const allH5 = document.querySelectorAll('h5');
        console.log(`找到 ${allH5.length} 个 h5 元素`);
        paperTitles = Array.from(allH5)
          .map(h5 => h5.textContent.trim())
          .filter(title => title.length > 10 && title.length < 200);
      }
      
      console.log(`提取到 ${paperTitles.length} 篇论文标题:`, paperTitles.slice(0, 3));
      
      if (paperTitles.length === 0) {
        alert('未找到论文标题。请确认页面结构是否发生变化。\n\n提示：请访问 https://eurocrypt.iacr.org/2025/acceptedpapers.php');
        return;
      }
      
      // 显示处理中状态
      button.textContent = '🔄 处理中...';
      button.disabled = true;
      progressDiv.style.display = 'block';
      progressText.textContent = `准备下载 ${paperTitles.length} 篇论文...`;
      
      // 向 background script 发送消息
      console.log('发送下载请求到 background script...');
      chrome.runtime.sendMessage({
        action: 'downloadPapers',
        papers: paperTitles
      }, (response) => {
        if (chrome.runtime.lastError) {
          console.error('发送消息失败:', chrome.runtime.lastError);
          alert('发送下载请求失败: ' + chrome.runtime.lastError.message + '\n\n请检查扩展是否正常工作');
          button.disabled = false;
          button.textContent = '📥 下载所有论文';
          progressDiv.style.display = 'none';
        } else {
          console.log('下载请求已发送，响应:', response);
        }
      });
    });
    
    container.appendChild(progressDiv);
    container.appendChild(button);
    document.body.appendChild(container);
  }
  
  // 监听来自 background 的消息
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'updateStatus') {
      const progressDiv = document.getElementById('download-progress');
      const progressFill = document.getElementById('progress-fill');
      const progressText = document.getElementById('progress-text');
      
      if (progressDiv && progressFill && progressText) {
        progressDiv.style.display = 'block';
        progressFill.style.width = request.progress + '%';
        progressText.textContent = `(${request.completed}/${request.total}) ${request.currentPaper.substring(0, 40)}...`;
      }
      sendResponse({ success: true });
    } else if (request.action === 'resetButton') {
      const button = document.getElementById('download-all-papers-btn');
      const progressDiv = document.getElementById('download-progress');
      
      if (button) {
        button.disabled = false;
        button.textContent = '📥 下载所有论文';
      }
      if (progressDiv) {
        progressDiv.style.display = 'none';
      }
      sendResponse({ success: true });
    }
    return true;
  });
  
  // 页面加载完成后添加按钮
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', addDownloadButton);
  } else {
    addDownloadButton();
  }