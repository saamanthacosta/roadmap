import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/components/chat/App'
import { I18nProvider } from '@/i18n/i18n-context'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </React.StrictMode>
)
