import React, { useState, useRef, useEffect } from "react";
import {
  Send,
  Bot,
  User,
  Loader,
  ArrowLeft,
  FileText,
  AlertTriangle,
  Clock,
  Search,
  X,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import { useHistoryManager } from "./HistoryManager";
import { useLocation, Link } from "react-router-dom";

const ErrorAlert = ({ message }) => (
  <div className="flex items-center gap-2 bg-red-500/10 text-red-400 px-4 py-2 rounded-lg">
    <AlertTriangle className="h-4 w-4" />
    <p className="text-sm">{message}</p>
  </div>
);

const parseCsv = (content) => {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];
    const nextCharacter = content[index + 1];

    if (character === '"') {
      if (quoted && nextCharacter === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && nextCharacter === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }

  if (cell !== "" || row.length > 0) {
    row.push(cell);
    if (row.some((value) => value.trim() !== "")) rows.push(row);
  }

  return rows;
};

const parseTextRows = (content) => {
  const windowsLogPattern =
    /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}),\s*([^\s]+)\s+([^\s]+)\s+(.*)$/;

  return [
    ["Line", "Timestamp", "Level", "Component", "Content"],
    ...content.split(/\r?\n/).map((line, index) => {
      const match = line.match(windowsLogPattern);

      if (match) {
        const [, timestamp, level, component, logContent] = match;
        return [String(index + 1), timestamp, level, component, logContent];
      }

      return [String(index + 1), "", "", "", line];
    }),
  ];
};

const ChatMessage = ({
  text,
  isBot,
  timestamp = new Date(),
  error,
  sources = [],
}) => {
  const isError = text.toLowerCase().includes("critical error") || error;

  return (
    <div className={`flex gap-3 ${isBot ? "justify-start" : "justify-end"}`}>
      <div
        className={`flex gap-3 max-w-[80%] ${
          isBot ? "flex-row" : "flex-row-reverse"
        }`}
      >
        <div className="flex-shrink-0 mt-1">
          {isBot ? (
            <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center">
              <Bot className="w-5 h-5 text-blue-400" />
            </div>
          ) : (
            <div className="w-8 h-8 rounded-lg bg-gray-700 flex items-center justify-center">
              <User className="w-5 h-5 text-gray-300" />
            </div>
          )}
        </div>

        <div
          className={`flex flex-col gap-1 ${
            isBot ? "items-start" : "items-end"
          }`}
        >
          <div
            className={`rounded-lg p-4 ${
              isBot
                ? isError
                  ? "bg-red-500/10 border border-red-500/20"
                  : "bg-blue-500/10 border border-blue-500/20"
                : "bg-gray-800 border border-gray-700"
            }`}
          >
            {isError && isBot && (
              <div className="flex items-center gap-2 text-red-400 mb-2">
                <AlertTriangle className="w-4 h-4" />
                <span className="font-medium">Critical Error Detected</span>
              </div>
            )}
            <div
              className={`text-sm prose prose-invert max-w-none ${
                isError && isBot ? "text-red-200" : "text-gray-200"
              }`}
            >
              {isBot ? (
                <ReactMarkdown
                  components={{
                    code: ({ node, inline, className, children, ...props }) => (
                      <code
                        className={`${
                          inline
                            ? "bg-gray-800 px-1 py-0.5 rounded"
                            : "block bg-gray-800 p-4 rounded-lg"
                        } ${className}`}
                        {...props}
                      >
                        {children}
                      </code>
                    ),
                  }}
                >
                  {text}
                </ReactMarkdown>
              ) : (
                <p>{text}</p>
              )}
            </div>
          </div>
          {isBot && sources.length > 0 && (
            <details className="w-full text-xs text-gray-400">
              <summary className="cursor-pointer hover:text-gray-200">
                Evidence sources ({sources.length})
              </summary>
              <div className="mt-2 space-y-2">
                {sources.map((source) => (
                  <div
                    key={source.id}
                    className="rounded border border-gray-700 bg-gray-800/70 p-2"
                  >
                    <div className="mb-1 text-gray-500">
                      {source.id} · {source.metadata?.source || "uploaded log"}
                    </div>
                    <pre className="max-h-40 overflow-auto whitespace-pre-wrap font-mono text-gray-300">
                      {source.content}
                    </pre>
                  </div>
                ))}
              </div>
            </details>
          )}
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <Clock className="w-3 h-3" />
            {timestamp.toLocaleTimeString()}
          </div>
        </div>
      </div>
    </div>
  );
};

const QuerySuggestion = ({ text, onClick }) => (
  <button
    onClick={onClick}
    className="flex items-center gap-2 w-full text-left p-3 rounded-lg bg-gray-800/50 
             text-gray-300 hover:bg-gray-800 transition-colors text-sm group"
  >
    <Search className="w-4 h-4 text-gray-400 group-hover:text-blue-400 transition-colors" />
    {text}
  </button>
);

export default function ChatPage() {
  const location = useLocation();
  const fileName = location.state?.fileName || "Uploaded file";
  const fileContent = location.state?.fileContent || "";
  const isCsv = fileName.toLowerCase().endsWith(".csv");
  const csvRows = isCsv ? parseCsv(fileContent) : [];
  const textRows = !isCsv ? parseTextRows(fileContent) : [];
  const previewRows = isCsv ? csvRows : textRows;
  const [isFileExpanded, setIsFileExpanded] = useState(false);
  const [fileFilter, setFileFilter] = useState("");
  // const { updateHistory } = useHistoryManager();
  const historyId = location.state?.historyId;

  // const handleNewMessage = (message) => {
  //   if (historyId) {
  //     updateHistory(historyId, {
  //       messageCount: messages.length + 1,
  //       lastMessage: message.text,
  //     });
  //   }
  // };

  const [messages, setMessages] = useState([
    {
      text: "I've analyzed your security logs. Ask me about specific events, errors, or patterns.",
      isBot: true,
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const messagesEndRef = useRef(null);

  // handleNewMessage(messages)
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === "Escape") setIsFileExpanded(false);
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, []);

  const normalizedFileFilter = fileFilter.trim().toLowerCase();
  const filteredPreviewRows = normalizedFileFilter
    ? [
        previewRows[0] || [],
        ...previewRows.slice(1).filter((row) =>
          row.some((value) =>
            String(value).toLowerCase().includes(normalizedFileFilter)
          )
        ),
      ]
    : previewRows;

  const queryRAG = async (query) => {
    try {
      const response = await fetch("http://localhost:8000/query", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query }),
      });

      if (!response.ok) throw new Error(`API Error: ${response.status}`);
      return await response.json();
    } catch (error) {
      console.error("Query Error:", error);
      throw error;
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMessage = input.trim();
    setInput("");
    setError(null);

    setMessages((prev) => [
      ...prev,
      {
        text: userMessage,
        isBot: false,
        timestamp: new Date(),
      },
    ]);

    setIsLoading(true);

    try {
      const { response, sources = [] } = await queryRAG(userMessage);

      setMessages((prev) => [
        ...prev,
        {
          text: response,
          sources,
          isBot: true,
          timestamp: new Date(),
        },
      ]);
    } catch (error) {
      setError("Failed to get response. Please try again.");
      setMessages((prev) => [
        ...prev,
        {
          text: "I apologize, but I encountered an error processing your request. Please try again.",
          isBot: true,
          error: true,
          timestamp: new Date(),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="h-screen flex flex-col bg-gradient-to-b from-gray-900 to-gray-800">
      <header className="border-b border-gray-700 bg-gray-900/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <a
                href="/"
                className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
                <span>Back</span>
              </a>
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-blue-400" />
                <h1 className="text-lg font-semibold text-white">
                  Security Log Analysis
                </h1>
              </div>
            </div>
            <div className="ml-auto flex items-center gap-4">
              {error && <ErrorAlert message={error} />}
                <Link
                  to="/dashboard"
                  className="flex items-center gap-2 text-gray-400 hover:text-white"
                >
                  <Clock className="w-5 h-5" />
                  View Dashboard
                </Link>
              {fileContent && (
                <button
                  type="button"
                  onClick={() => setIsFileExpanded(true)}
                  className="rounded-lg border border-blue-400/40 bg-blue-500/10 px-3 py-2 text-sm text-blue-300 transition-colors hover:bg-blue-500/20 hover:text-white"
                >
                  Expand file
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {isFileExpanded && fileContent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-6 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview of ${fileName}`}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsFileExpanded(false);
          }}
        >
          <div className="flex h-[80vh] w-[80vw] max-w-[1400px] flex-col overflow-hidden rounded-xl border border-gray-600 bg-gray-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-700 px-5 py-4">
              <div>
                <h2 className="text-lg font-semibold text-white">{fileName}</h2>
                <p className="text-xs text-gray-400">
                  {isCsv
                    ? "CSV spreadsheet preview"
                    : "Text file preview · parsed log fields"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
                  <input
                    type="search"
                    value={fileFilter}
                    onChange={(event) => setFileFilter(event.target.value)}
                    placeholder={isCsv ? "Filter rows..." : "Search lines..."}
                    aria-label={`Filter ${fileName}`}
                    className="w-56 rounded-lg border border-gray-700 bg-gray-800 py-2 pl-9 pr-3 text-sm text-white placeholder-gray-500 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setIsFileExpanded(false)}
                  className="rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-800 hover:text-white"
                  aria-label="Close file preview"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-4">
              <table className="min-w-full border-collapse text-left text-sm text-gray-200">
                <tbody>
                  {filteredPreviewRows.map((row, rowIndex) => (
                    <tr
                      key={`row-${rowIndex}`}
                      className={
                        rowIndex === 0
                          ? "bg-blue-500/15"
                          : "hover:bg-gray-800/70"
                      }
                    >
                      {row.map((value, cellIndex) => {
                        const Cell = rowIndex === 0 ? "th" : "td";
                        return (
                          <Cell
                            key={`cell-${rowIndex}-${cellIndex}`}
                            className="border border-gray-700 px-3 py-2 align-top whitespace-pre-wrap"
                          >
                            {value}
                          </Cell>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              {normalizedFileFilter && filteredPreviewRows.length === 1 && (
                <p className="p-4 text-sm text-gray-400">
                  No matching rows found.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 overflow-hidden">
        <div className="h-full max-w-7xl mx-auto px-4 py-6">
          <div className="flex gap-6 h-full">
            <div className="flex-1 flex flex-col bg-gray-900 rounded-xl border border-gray-700 overflow-hidden">
              <div className="flex-1 overflow-y-auto p-4 space-y-6">
                {messages.map((message, index) => (
                  <ChatMessage key={index} {...message} />
                ))}
                {isLoading && (
                  <div className="flex items-center gap-3 text-blue-400 p-4">
                    <Loader className="w-4 h-4 animate-spin" />
                    <span className="text-sm">
                      Analyzing logs and generating response...
                    </span>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              <form
                onSubmit={handleSubmit}
                className="border-t border-gray-700 p-4"
              >
                <div className="flex gap-4">
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask about specific events, errors, or patterns in your logs..."
                    className="flex-1 bg-gray-800 text-white rounded-lg px-4 py-3 
                             focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                    disabled={isLoading}
                  />
                  <button
                    type="submit"
                    disabled={isLoading || !input.trim()}
                    className="bg-blue-500 hover:bg-blue-600 disabled:bg-gray-600 
                             disabled:cursor-not-allowed text-white rounded-lg px-6 py-3 
                             transition-colors duration-200 flex items-center gap-2"
                  >
                    <Send className="w-4 h-4" />
                    Send
                  </button>
                </div>
              </form>
            </div>

            <div className="w-80 space-y-6 hidden lg:block">
              <div className="bg-gray-900 rounded-xl border border-gray-700 p-4">
                <h3 className="text-lg font-semibold text-white mb-4">
                  Quick Queries
                </h3>
                <div className="space-y-2">
                  <QuerySuggestion
                    text="Show critical errors"
                    onClick={() => setInput("What are the critical errors?")}
                  />
                  <QuerySuggestion
                    text="Find failed login attempts"
                    onClick={() =>
                      setInput("Show me all failed login attempts")
                    }
                  />
                  <QuerySuggestion
                    text="List suspicious IPs"
                    onClick={() => setInput("List any suspicious IP addresses")}
                  />
                </div>
              </div>

              <div className="bg-gray-900 rounded-xl border border-gray-700 p-4">
                <h3 className="text-lg font-semibold text-white mb-4">
                  Analysis Tips
                </h3>
                <ul className="space-y-3 text-sm text-gray-400">
                  <li className="flex items-start gap-2">
                    <Clock className="w-4 h-4 mt-0.5 text-blue-400" />
                    Specify time ranges for targeted analysis
                  </li>
                  <li className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 mt-0.5 text-blue-400" />
                    Look for patterns in error messages
                  </li>
                  <li className="flex items-start gap-2">
                    <Search className="w-4 h-4 mt-0.5 text-blue-400" />
                    Use specific error codes when available
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
