import React, { useState } from 'react'

export default function App() {
  const [message, setMessage] = useState('')
  const [messages, setMessages] = useState<string[]>([])

  const handleSend = () => {
    if (!message.trim()) return
    setMessages([...messages, message])
    setMessage('')
    // TODO: Send to LLM and get roadmap response
  }

  return (
    <div className="min-h-screen bg-gray-100 p-8">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-2xl font-bold mb-6 text-center">Study Roadmap Generator</h1>
        
        <div className="space-y-4 max-h-80 overflow-y-auto">
          {messages.map((msg, i) => (
            <div key={i} className="p-4 bg-white rounded-lg shadow">
              <p>{msg}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex gap-2">
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="flex-1 border rounded-l-lg padding px-4"
            placeholder="Ask about your study topic..."
          />
          <button
            onClick={handleSend}
            className="border rounded-r-lg padding bg-blue-600 text-white"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  )
}
