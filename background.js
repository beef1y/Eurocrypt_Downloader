// Service Worker 初始化
console.log('Eurocrypt Downloader Service Worker 已加载');

// 全局注册通知按钮点击监听器
chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
  if (buttonIndex === 0) {
    // 打开下载文件夹 - 使用 downloads API 打开下载页面
    chrome.tabs.create({
      url: "chrome://downloads"
    });
  } else if (buttonIndex === 1) {
    // 打开设置指南
    chrome.tabs.create({
      url: "https://support.google.com/chrome/answer/95759?hl=zh-Hans"
    });
  }
});

// 扩展安装/更新时的处理
chrome.runtime.onInstalled.addListener((details) => {
  console.log('扩展已安装/更新:', details.reason);
  if (details.reason === 'update') {
    // 更新时清除可能的缓存
    console.log('扩展已更新，请重新加载页面以确保使用最新版本');
  }
});

// 处理来自 content script 的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'downloadPapers') {
    downloadAllPapers(message.papers);
    sendResponse({ success: true });
    return true;
  }
  return false;
});
  
  // 搜索 ePrint 获取 PDF 链接（使用正则表达式解析HTML，因为Service Worker不支持DOMParser）
  async function searchEprintPDF(title) {
    try {
      console.log(`开始搜索论文: "${title}"`);
      
      // 清理标题：使用 encodeURIComponent 直接编码，保留所有字符
      // 但是为了搜索效果更好，我们可以提取关键词部分
      // 对于包含特殊字符的标题，直接编码原始标题效果更好
      const searchWords = title.trim();
      const searchUrl = `https://eprint.iacr.org/search?q=${encodeURIComponent(searchWords)}`;
      console.log(`搜索标题: "${searchWords}", 搜索URL: ${searchUrl}`);
      
      const response = await fetch(searchUrl, {
        method: 'GET',
        headers: {
          'Accept': 'text/html'
        }
      });
      
      if (!response.ok) {
        console.error(`搜索请求失败: ${response.status}`);
        return null;
      }
      
      const html = await response.text();
      
      // 方法1: 优先查找搜索结果中直接包含的PDF链接
      // 匹配: <a href="/2024/397.pdf">(PDF)</a> 或 <a href="/2024/397.pdf" >(PDF)</a> 等变体
      const directPdfPatterns = [
        /<a[^>]*href=["'](\/\d{4}\/\d+\.pdf)["'][^>]*>\s*\(PDF\)\s*<\/a>/i,
        /<a[^>]*href=["'](\/\d{4}\/\d+\.pdf)["'][^>]*>.*?\(PDF\)/i,
        /href=["'](\/\d{4}\/\d+\.pdf)["'][^>]*>.*?\(PDF\)/i,
        /<a[^>]*href=["'](\/\d{4}\/\d+\.pdf)["']/i // 更宽松的匹配，只要求有PDF链接
      ];
      
      for (const pattern of directPdfPatterns) {
        const match = html.match(pattern);
        if (match && match[1]) {
          const pdfPath = match[1];
          const pdfUrl = `https://eprint.iacr.org${pdfPath}`;
          console.log(`找到直接PDF链接: ${pdfUrl}`);
          return pdfUrl;
        }
      }
      
      // 方法2: 查找 paperlink 链接 (如: <a class="paperlink" href="/2024/324">)
      // 更宽松的匹配，允许属性顺序不同
      const paperlinkPatterns = [
        /<a[^>]*class=["']paperlink["'][^>]*href=["'](\/\d{4}\/\d+)["'][^>]*>/i,
        /<a[^>]*href=["'](\/\d{4}\/\d+)["'][^>]*class=["']paperlink["'][^>]*>/i,
        /class=["']paperlink["'][^>]*href=["'](\/\d{4}\/\d+)["']/i
      ];
      
      for (const pattern of paperlinkPatterns) {
        const match = html.match(pattern);
        if (match && match[1]) {
          const href = match[1];
          // 直接构造 PDF URL
          const pdfUrl = `https://eprint.iacr.org${href}.pdf`;
          console.log(`找到paperlink: ${href}, 构造PDF URL: ${pdfUrl}`);
          return pdfUrl;
        }
      }
      
      // 方法3: 查找匹配年份/ID格式的链接 (如: /2024/324)
      // 在搜索结果区域查找第一个匹配的链接
      const resultsSection = html.match(/<div[^>]*class="[^"]*results[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
      const searchArea = resultsSection ? resultsSection[1] : html;
      
      const yearIdPattern = /href=["'](\/\d{4}\/\d+)["']/g;
      let match;
      const foundLinks = [];
      while ((match = yearIdPattern.exec(searchArea)) !== null) {
        const href = match[1];
        // 检查是否是论文链接（排除其他链接）
        if (href.match(/^\/\d{4}\/\d+$/) && !foundLinks.includes(href)) {
          foundLinks.push(href);
        }
      }
      
      // 使用第一个找到的链接
      if (foundLinks.length > 0) {
        const href = foundLinks[0];
        const pdfUrl = `https://eprint.iacr.org${href}.pdf`;
        console.log(`从备用链接构造PDF: ${pdfUrl}`);
        return pdfUrl;
      }
      
      console.warn(`未找到论文 "${title}" 的链接`);
      return null;
      
    } catch (error) {
      console.error(`搜索 "${title}" 时出错:`, error);
      return null;
    }
  }
  
  // 从 URL 提取原始文件名 (如: https://eprint.iacr.org/2024/1621.pdf -> 2024/1621.pdf)
  function getOriginalFilename(url) {
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname; // 如: /2024/1621.pdf
      const filename = pathname.substring(1); // 移除开头的 /
      return filename; // 返回: 2024/1621.pdf
    } catch (e) {
      // 如果 URL 解析失败，尝试手动提取
      const match = url.match(/\/(\d{4}\/\d+\.pdf)$/);
      if (match) {
        return match[1];
      }
      // 最后备用：使用 URL 的最后部分
      const parts = url.split('/');
      return parts[parts.length - 1] || 'paper.pdf';
    }
  }
  
  // 检查论文是否已下载（通过存储记录和下载历史中的文件名）
  async function isPaperDownloaded(pdfUrl, filename) {
    try {
      // 方法1: 检查存储的记录
      const result = await chrome.storage.local.get(['downloadedPapers']);
      const downloadedPapers = result.downloadedPapers || [];
      if (downloadedPapers.includes(pdfUrl)) {
        console.log(`通过存储记录发现已下载: ${filename}`);
        return true;
      }
      
      // 方法2: 检查Chrome下载历史中是否有相同文件名的文件
      // 提取文件名用于搜索（如: 2024/1621.pdf -> 1621.pdf 和 1621）
      const filenameParts = filename.split('/');
      const filenameOnly = filenameParts[filenameParts.length - 1]; // 如: 1621.pdf
      const filenameWithoutExt = filenameOnly.replace(/\.pdf$/i, ''); // 如: 1621
      
      return new Promise((resolve) => {
        // 搜索下载历史，使用文件名ID部分搜索（最有可能匹配的唯一标识）
        // 例如：2024/1621.pdf -> 搜索 "1621.pdf" 或 "1621"
        chrome.downloads.search({
          query: [filenameOnly] // 搜索包含文件名的记录（如: 1621.pdf）
        }, (downloads) => {
          if (chrome.runtime.lastError) {
            console.error('搜索下载历史时出错:', chrome.runtime.lastError);
            resolve(false);
            return;
          }
          
          // 检查是否有匹配的下载记录
          for (const download of downloads) {
            const downloadFilename = download.filename || '';
            const downloadUrl = download.url || '';
            
            // 检查文件名是否匹配（支持多种格式）
            // 1. URL 完全匹配
            if (downloadUrl === pdfUrl) {
              console.log(`通过下载历史URL发现已下载: ${filename}`);
              markPaperAsDownloaded(pdfUrl).catch(console.error);
              resolve(true);
              return;
            }
            
            // 2. 文件名匹配（支持多种路径格式）
            // 检查是否包含关键文件名部分
            const normalizedDownloadFilename = downloadFilename.replace(/\\/g, '/').toLowerCase();
            const normalizedFilename = filename.replace(/\\/g, '/').toLowerCase();
            
            // 匹配方式：
            // - 文件名以完整路径结尾（如: E:/Eurocrypt2025/2024/1621.pdf）
            // - 文件名包含关键部分（如: 1621.pdf 或 2024/1621.pdf）
            if (normalizedDownloadFilename.endsWith(normalizedFilename) ||
                normalizedDownloadFilename.includes(filenameOnly.toLowerCase()) ||
                normalizedDownloadFilename.includes(filenameWithoutExt)) {
              console.log(`通过下载历史文件名发现已下载: ${filename} (${downloadFilename})`);
              markPaperAsDownloaded(pdfUrl).catch(console.error);
              resolve(true);
              return;
            }
          }
          
          resolve(false);
        });
      });
      
    } catch (error) {
      console.error('检查下载状态时出错:', error);
      return false;
    }
  }
  
  // 标记论文为已下载
  async function markPaperAsDownloaded(pdfUrl) {
    try {
      const result = await chrome.storage.local.get(['downloadedPapers']);
      const downloadedPapers = result.downloadedPapers || [];
      if (!downloadedPapers.includes(pdfUrl)) {
        downloadedPapers.push(pdfUrl);
        await chrome.storage.local.set({ downloadedPapers: downloadedPapers });
        console.log(`已标记为已下载: ${pdfUrl}`);
      }
    } catch (error) {
      console.error('标记下载状态时出错:', error);
    }
  }
  
  // 下载单个 PDF (不重命名，使用原始文件名)
  async function downloadPDF(url, title) {
    try {
      // 获取原始文件名 (如: 2024/1621.pdf)
      const originalFilename = getOriginalFilename(url);
      
      // 检查是否已下载（传入文件名用于检查）
      const alreadyDownloaded = await isPaperDownloaded(url, originalFilename);
      if (alreadyDownloaded) {
        console.log(`论文已下载，跳过: ${title} (${originalFilename})`);
        return 'skipped';
      }
      
      console.log(`下载文件: ${originalFilename} (${title})`);
      
      // 创建下载项
      // 注意: Chrome扩展无法直接指定绝对路径E:/，只能通过Chrome设置
      // 这里使用相对路径，文件会保存到Chrome设置的下载目录
      const downloadId = await new Promise((resolve, reject) => {
        chrome.downloads.download({
          url: url,
          filename: originalFilename, // 使用原始文件名，不重命名
          saveAs: false,
          conflictAction: 'uniquify'
        }, (downloadId) => {
          if (chrome.runtime.lastError) {
            console.error('下载错误:', chrome.runtime.lastError);
            reject(chrome.runtime.lastError);
          } else {
            console.log(`下载成功，ID: ${downloadId}, 文件: ${originalFilename}`);
            resolve(downloadId);
          }
        });
      });
      
      // 标记为已下载
      await markPaperAsDownloaded(url);
      
      return true;
    } catch (error) {
      console.error(`下载 "${title}" 时出错:`, error);
      return false;
    }
  }
  
  // 下载所有论文
  async function downloadAllPapers(paperTitles) {
    console.log(`开始下载 ${paperTitles.length} 篇论文`);
    
    if (!paperTitles || paperTitles.length === 0) {
      console.error('论文列表为空');
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icon.png',
        title: '错误',
        message: '未找到论文标题，请检查页面是否正确加载',
        priority: 2
      });
      return;
    }
    
    let successCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    let totalCount = paperTitles.length;
    
    // 通知用户开始下载
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icon.png',
      title: '开始下载',
      message: `即将下载 ${totalCount} 篇论文\n\n注意：请确保Chrome下载位置设置为 E:\\Eurocrypt2025`,
      priority: 2
    });
    
    // 逐个处理论文
    for (let i = 0; i < paperTitles.length; i++) {
      const title = paperTitles[i];
      console.log(`处理 (${i+1}/${totalCount}): ${title}`);
      
      // 更新页面状态
      chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
        if (tabs[0]?.id) {
          chrome.tabs.sendMessage(tabs[0].id, {
            action: 'updateStatus',
            progress: Math.round((i + 1) / totalCount * 100),
            currentPaper: title,
            completed: i + 1,
            total: totalCount
          }).catch(console.error);
        }
      });
      
      // 搜索 PDF 链接
      const pdfUrl = await searchEprintPDF(title);
      
      if (pdfUrl) {
        console.log(`找到PDF链接: ${pdfUrl}`);
        const result = await downloadPDF(pdfUrl, title);
        if (result === true) {
          successCount++;
          console.log(`✓ 成功下载: ${title}`);
        } else if (result === 'skipped') {
          skippedCount++;
          console.log(`⊘ 跳过（已下载）: ${title}`);
        } else {
          failedCount++;
          console.error(`✗ 下载失败: ${title}`);
        }
      } else {
        failedCount++;
        console.error(`✗ 未找到PDF链接: ${title}`);
      }
      
      // 避免请求过于频繁
      await new Promise(resolve => setTimeout(resolve, 1500));
    }
    
    // 完成后通知用户
    const summary = `成功: ${successCount} | 跳过: ${skippedCount} | 失败: ${failedCount} | 总计: ${totalCount}`;
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icon.png',
      title: '下载完成!',
      message: `${summary}\n\n如未保存到E盘，请检查Chrome下载设置`,
      priority: 2,
      buttons: [
        { title: "打开下载页面" },
        { title: "查看设置指南" }
      ]
    });
    
    // 重置页面按钮
    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
      if (tabs[0]?.id) {
        chrome.tabs.sendMessage(tabs[0].id, {
          action: 'resetButton'
        }).catch(console.error);
      }
    });
  }