import React, { useState } from 'react';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import { Outlet } from 'react-router-dom';

class PageErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }
  componentDidCatch(error) {
    console.error('Page render error:', error);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ maxWidth: '520px', margin: '64px auto', padding: '28px', background: '#fff', borderRadius: '16px', border: '1px solid #E2E8F0', textAlign: 'center' }}>
          <h3 style={{ margin: '0 0 8px', color: '#0F172A' }}>Something went wrong loading this page</h3>
          <p style={{ margin: '0 0 18px', fontSize: '13px', color: '#64748B' }}>{this.state.message}</p>
          <button
            className="btn btn-primary"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              window.location.reload();
            }}
          >
            Reload Page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function Layout() {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="admin-layout">
      {mobileOpen && (
        <div 
          className="sidebar-backdrop" 
          onClick={() => setMobileOpen(false)} 
        />
      )}
      <Sidebar 
        isCollapsed={isCollapsed} 
        onToggle={() => setIsCollapsed(!isCollapsed)} 
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div 
        className={`content-wrapper ${isCollapsed ? 'is-collapsed' : ''}`}
      >
        <TopBar onToggleSidebar={() => setMobileOpen(prev => !prev)} />
        <main className="main-content">
          <PageErrorBoundary>
            <Outlet />
          </PageErrorBoundary>
        </main>
      </div>
    </div>
  );
}
