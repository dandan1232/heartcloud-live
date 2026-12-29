import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import HeartWordCloud from '../components/HeartWordCloud';
import {
  wsClient,
  fetchActivePage,
  fetchPages,
  fetchSubmissions,
  createNewPage,
  switchPage,
  clearPage
} from '../lib/realtime';
import { classroomSnapshot, frequencyCsv } from '../lib/wordUtils';

function ScreenPage() {
  const [activePageId, setActivePageId] = useState(null);
  const [pages, setPages] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  const activePageIdRef = useRef(null);
  const requestVersion = useRef(0);
  const cloud = useRef(null);

  const loadPage = useCallback(async pageId => {
    const version = ++requestVersion.current;
    activePageIdRef.current = pageId;
    setActivePageId(pageId);
    setSubmissions([]);
    setLoading(true);
    setMessage('');
    try {
      const rows = await fetchSubmissions(pageId);
      if (version !== requestVersion.current) return;
      if (!Array.isArray(rows)) throw new Error('Invalid page data');
      // Keep arrivals received over WebSocket while the page was loading.
      setSubmissions(live => [...new Map([...rows, ...live].map(item => [item.id, item])).values()]);
      setLoading(false);
    } catch {
      if (version === requestVersion.current) setMessage('当前页加载失败，请重新选择该页再导出。');
    }
  }, []);

  const handleNewSubmission = useCallback((submission) => {
    if (submission.page_id === activePageIdRef.current) {
      setSubmissions(prev => {
        if (prev.some(item => item.id === submission.id)) return prev;
        return [...prev, submission];
      });
    }
  }, []);

  const handlePageChanged = useCallback((data) => {
    loadPage(data.active_page_id);
    if (data.page) {
      setPages(prev => {
        if (prev.find(p => p.id === data.page.id)) return prev;
        return [...prev, data.page];
      });
    }
  }, [loadPage]);

  const handleInit = useCallback((data) => {
    setPages(data.pages);
    loadPage(data.active_page_id);
  }, [loadPage]);

  const handlePageCleared = useCallback((data) => {
    if (data.page_id === activePageIdRef.current) {
      requestVersion.current++;
      setSubmissions([]);
      setLoading(false);
      setMessage('');
    }
  }, []);

  useEffect(() => {
    const initialVersion = requestVersion.current;
    const initData = async () => {
      try {
        const [activePageRes, pagesRes] = await Promise.all([
          fetchActivePage(),
          fetchPages()
        ]);

        if (initialVersion !== requestVersion.current) return;
        setPages(pagesRes);
        loadPage(activePageRes.active_page_id);
      } catch (error) {
        console.error('Failed to initialize data:', error);
      }
    };

    initData();

    wsClient.connect();

    wsClient.on('new_submission', handleNewSubmission);
    wsClient.on('page_changed', handlePageChanged);
    wsClient.on('init', handleInit);
    wsClient.on('page_cleared', handlePageCleared);

    return () => {
      requestVersion.current++;
      wsClient.off('new_submission', handleNewSubmission);
      wsClient.off('page_changed', handlePageChanged);
      wsClient.off('init', handleInit);
      wsClient.off('page_cleared', handlePageCleared);
      wsClient.disconnect();
    };
  }, [loadPage, handleNewSubmission, handlePageChanged, handleInit, handlePageCleared]);

  const handleNewPage = async () => {
    try {
      await createNewPage();
    } catch (error) {
      console.error('Failed to create new page:', error);
    }
  };

  const handleSwitchPage = async (pageId) => {
    try {
      await switchPage(pageId);
    } catch (error) {
      console.error('Failed to switch page:', error);
    }
  };

  const handleClearPage = async () => {
    try {
      await clearPage();
    } catch (error) {
      console.error('Failed to clear page:', error);
    }
  };

  const activePage = pages.find(p => p.id === activePageId);
  const { total: totalSubmissions, words: wordCloudData } = useMemo(
    () => classroomSnapshot(submissions, activePageId), [submissions, activePageId]
  );
  const canExport = activePage && !loading && wordCloudData.length > 0;

  function exportPage(format) {
    if (!canExport || activePageIdRef.current !== activePageId) return;
    const csv = format === 'csv';
    const link = document.createElement('a');
    let url;
    try {
      url = csv ? URL.createObjectURL(new Blob([frequencyCsv(wordCloudData)], { type: 'text/csv;charset=utf-8' }))
        : cloud.current?.image();
      if (!url) {
        setMessage('词云正在绘制，请稍后再导出。');
        return;
      }
      link.href = url;
      link.download = `第${activePage.page_no}页-${csv ? '词频' : '词云'}.${format}`;
      link.click();
      setMessage(`已请求下载第 ${activePage.page_no} 页的${csv ? '匿名词频表' : '词云图片'}。`);
    } catch {
      setMessage('导出失败，请稍后重试。');
    } finally {
      if (csv && url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  return (
    <div className="screen-page">
      <div className="screen-header">
        <h1 className="screen-title">欢迎来到我们的课堂</h1>

        <div className="screen-stats">
          <div className="stat-item">
            <div className="stat-label">当前页面</div>
            <div className="stat-value">第 {activePage?.page_no || 1} 页</div>
          </div>
          <div className="stat-item">
            <div className="stat-label">提交总数</div>
            <div className="stat-value">{totalSubmissions}</div>
          </div>
          <div className="stat-item">
            <div className="stat-label">不同词语</div>
            <div className="stat-value">{wordCloudData.length}</div>
          </div>
        </div>

        <div className="screen-actions">
          <button className="new-page-btn" onClick={handleNewPage}>
            + 新建页面
          </button>
          <button className="clear-btn" onClick={handleClearPage}>
            清空
          </button>
        </div>
      </div>

      <div className="page-tabs">
        {pages.map(page => (
          <button
            key={page.id}
            className={`page-tab ${page.id === activePageId ? 'active' : ''}`}
            onClick={() => handleSwitchPage(page.id)}
          >
            第 {page.page_no} 页
          </button>
        ))}
      </div>

      <div className="screen-export">
        <button disabled={!canExport} onClick={() => exportPage('png')}>导出词云图片</button>
        <button disabled={!canExport} onClick={() => exportPage('csv')}>导出匿名词频表</button>
        <span role="status">{message || '只导出当前页，词频表仅含词语和次数。'}</span>
      </div>

      <div className="wordcloud-container">
        {wordCloudData.length > 0 ? (
          <HeartWordCloud key={activePageId} ref={cloud} data={wordCloudData} />
        ) : (
          <div className="wordcloud-empty">
            {loading && !message ? '正在加载当前页…' : '等待学生提交...'}
          </div>
        )}
      </div>
    </div>
  );
}

export default ScreenPage;
