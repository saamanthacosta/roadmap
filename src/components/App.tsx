import React, { useState } from 'react'
import SettingsPanel from './SettingsPanel'
import { resolveProvider } from '../lib/settings/llm-settings'
import { useLlmSettings } from '../lib/settings/use-llm-settings'

export default function App() {
  const [message, setMessage] = useState('')
  const [messages, setMessages] = useState<string[]>([])
  const { settings, save, clearKey, isConfigured } = useLlmSettings()

  const handleSend = () => {
    if (!message.trim()) return
    setMessages([...messages, message])
    setMessage('')
    // TODO: Send to LLM and get roadmap response
  }

  const providerLabel = resolveProvider(settings.providerId).label

  return (
    <div className="min-h-screen bg-gray-100 p-8">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-2xl font-bold mb-6 text-center">Study Roadmap Generator</h1>

        <SettingsPanel settings={settings} onSave={save} onClearKey={clearKey} />

        <div className="space-y-4 max-h-80 overflow-y-auto">
          {messages.map((msg, i) => (
            <div key={i} className="p-4 bg-white rounded-lg shadow">
              <p>{msg}</p>
            </div>
          ))}
        </div>

        <div className="mt-4">
          <div className="flex gap-2">
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="flex-1 border rounded-l-lg padding px-4"
              placeholder="Ask about your study topic..."
            />
            <button
              onClick={handleSend}
              disabled={!isConfigured}
              className="border rounded-r-lg padding bg-blue-600 text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              Send
            </button>
          </div>
          {!isConfigured && (
            <p className="mt-2 text-sm text-amber-700">
              Add your {providerLabel} API key in Settings to enable Send.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
