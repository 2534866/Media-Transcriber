import { GoogleGenAI } from "@google/genai";
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { createRoot } from 'react-dom/client';

const App = () => {
    const [file, setFile] = useState<File | null>(null);
    const [transcription, setTranscription] = useState<string>('');
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string>('');
    const [isDragging, setIsDragging] = useState<boolean>(false);

    // New state for features
    const [shouldIdentifySpeakers, setShouldIdentifySpeakers] = useState<boolean>(false);
    const [translationLanguage, setTranslationLanguage] = useState<string>('pt');
    const [translatedText, setTranslatedText] = useState<string>('');
    const [isTranslating, setIsTranslating] = useState<boolean>(false);
    const [translationError, setTranslationError] = useState<string>('');
    const [isAutoPlay, setIsAutoPlay] = useState<boolean>(false);

    // New state for progress and stats
    const [mediaDuration, setMediaDuration] = useState<number | null>(null);
    const [progress, setProgress] = useState(0);
    const progressIntervalRef = useRef<NodeJS.Timeout | null>(null);


    const languages = [
        { code: 'pt', name: 'Português' },
        { code: 'en', name: 'Inglês' },
        { code: 'es', name: 'Espanhol' },
        { code: 'fr', name: 'Francês' },
        { code: 'de', name: 'Alemão' },
        { code: 'ja', name: 'Japonês' },
        { code: 'it', name: 'Italiano' },
    ];

    const clearState = () => {
        setFile(null);
        setTranscription('');
        setTranslatedText('');
        setError('');
        setTranslationError('');
        setMediaDuration(null);
        setProgress(0);
    };

    const handleFileChange = (selectedFile: File | null) => {
        clearState();
        if (selectedFile) {
            if (!selectedFile.type.startsWith('audio/') && !selectedFile.type.startsWith('video/')) {
                setError('Por favor, selecione um arquivo de áudio ou vídeo válido.');
                return;
            }
            setFile(selectedFile);
            
            // Get media duration
            const mediaElement = document.createElement(selectedFile.type.startsWith('video') ? 'video' : 'audio');
            mediaElement.src = URL.createObjectURL(selectedFile);
            mediaElement.onloadedmetadata = () => {
                setMediaDuration(mediaElement.duration);
                URL.revokeObjectURL(mediaElement.src);
            };
        }
    };
    
    useEffect(() => {
        return () => {
            if (progressIntervalRef.current) {
                clearInterval(progressIntervalRef.current);
            }
        };
    }, []);

    useEffect(() => {
        if (file && isAutoPlay) {
            handleTranscribe();
        }
    }, [file, isAutoPlay]);


    const handleFileDrop = useCallback((event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        setIsDragging(false);
        if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
            handleFileChange(event.dataTransfer.files[0]);
            event.dataTransfer.clearData();
        }
    }, []);
    
    const handleDragEvents = (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.type === 'dragenter' || event.type === 'dragover') {
            setIsDragging(true);
        } else if (event.type === 'dragleave') {
            setIsDragging(false);
        }
    };

    const fileToBase64 = (file: File): Promise<string> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = () => {
                const result = reader.result as string;
                resolve(result.split(',')[1]);
            };
            reader.onerror = (error) => reject(error);
        });
    };

    const handleTranscribe = async () => {
        if (!file) {
            setError('Por favor, selecione um arquivo primeiro.');
            return;
        }

        setIsLoading(true);
        setError('');
        setTranscription('');
        setTranslatedText('');
        setTranslationError('');
        setProgress(0);

        // Simulate progress with a more dynamic and fluid feel
        progressIntervalRef.current = setInterval(() => {
            setProgress(prev => {
                if (prev >= 99) {
                    return 99; // Hold at 99% until the API call finishes
                }
                // Move faster at the beginning and slow down significantly towards the end
                let increment = 0;
                if (prev < 60) {
                    increment = 1;      // Fast pace
                } else if (prev < 90) {
                    increment = 0.25;   // Slower pace
                } else {
                    increment = 0.05;   // Crawl towards the end
                }
                return Math.min(prev + increment, 99); // Cap at 99
            });
        }, 100); // Frequent updates for smoother visuals

        try {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const base64Data = await fileToBase64(file);

            const promptText = shouldIdentifySpeakers
                ? "Transcreva o seguinte arquivo de áudio/vídeo, identificando e rotulando cada orador (ex: Orador 1, Orador 2)."
                : "Transcreva o seguinte arquivo de áudio/vídeo.";

            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: {
                    parts: [
                        { text: promptText },
                        {
                            inlineData: {
                                mimeType: file.type,
                                data: base64Data,
                            },
                        },
                    ],
                },
            });
            
            const newTranscription = response.text;
            setTranscription(newTranscription);

            if (isAutoPlay) {
                const baseFilename = file.name.lastIndexOf('.') > 0 ? file.name.substring(0, file.name.lastIndexOf('.')) : file.name;
                downloadTextAsFile(newTranscription, `${baseFilename}_transcricao.txt`);
            }

        } catch (err) {
            console.error(err);
            setError('Falha ao transcrever o arquivo. Por favor, tente novamente.');
        } finally {
            if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
            setProgress(100);
            setTimeout(() => {
                setIsLoading(false);
            }, 500);
        }
    };

    const handleTranslate = async () => {
        if (!transcription) {
            setTranslationError('Não há texto para traduzir.');
            return;
        }

        setIsTranslating(true);
        setTranslationError('');
        setTranslatedText('');

        try {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const languageName = languages.find(l => l.code === translationLanguage)?.name;
            const prompt = `Traduza o seguinte texto para ${languageName}: "${transcription}"`;

            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: prompt,
            });
            
            setTranslatedText(response.text);
        } catch (err) {
            console.error(err);
            setTranslationError('Falha ao traduzir o texto. Tente novamente.');
        } finally {
            setIsTranslating(false);
        }
    };
    
    const copyToClipboard = (text: string) => {
        navigator.clipboard.writeText(text).catch(err => {
            console.error('Failed to copy text: ', err);
        });
    };

    const downloadTextAsFile = (text: string, filename: string) => {
        if (!text) return;
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', filename);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    const formatDuration = (seconds: number) => {
        const minutes = Math.floor(seconds / 60);
        const remainingSeconds = Math.floor(seconds % 60);
        return `${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
    }

    const baseFilename = file ? (file.name.lastIndexOf('.') > 0 ? file.name.substring(0, file.name.lastIndexOf('.')) : file.name) : 'arquivo';

    return (
        <div className="container">
            <header>
                <h1>Media Transcriber</h1>
                <p>Obtenha transcrições e traduções de seus arquivos de áudio e vídeo.</p>
            </header>

            <div 
                className={`file-drop-zone ${isDragging ? 'drag-over' : ''}`}
                onClick={() => document.getElementById('file-input')?.click()}
                onDrop={handleFileDrop}
                onDragEnter={handleDragEvents}
                onDragOver={handleDragEvents}
                onDragLeave={handleDragEvents}
                aria-label="Área para soltar ou selecionar arquivo"
                role="button"
                tabIndex={0}
            >
                <input 
                    type="file" 
                    id="file-input" 
                    accept="audio/*,video/*" 
                    onChange={(e) => handleFileChange(e.target.files ? e.target.files[0] : null)}
                    aria-hidden="true"
                />
                <div className="icon">🎤</div>
                <p>Arraste e solte seu arquivo aqui, ou clique para selecionar</p>
                {file && <p className="file-name">Selecionado: {file.name}</p>}
            </div>
            
            {mediaDuration !== null && (
                 <div className="stats-panel">
                    <div className="stat-item">
                        <span>Duração do Áudio/Vídeo</span>
                        <strong>{formatDuration(mediaDuration)}</strong>
                    </div>
                    <div className="stat-item">
                        <span>Minutos Convertidos</span>
                        <strong>{transcription ? formatDuration(mediaDuration) : '00:00'}</strong>
                    </div>
                </div>
            )}

            <div className="options-container">
                <input 
                    type="checkbox" 
                    id="identify-speakers" 
                    checked={shouldIdentifySpeakers} 
                    onChange={(e) => setShouldIdentifySpeakers(e.target.checked)}
                />
                <label htmlFor="identify-speakers">Identificar Oradores</label>
                <input 
                    type="checkbox" 
                    id="auto-play" 
                    checked={isAutoPlay} 
                    onChange={(e) => setIsAutoPlay(e.target.checked)}
                />
                <label htmlFor="auto-play">Auto Play</label>
            </div>

            <button className="btn" onClick={handleTranscribe} disabled={!file || isLoading}>
                {isLoading ? 'Transcrevendo...' : 'Transcrever'}
            </button>
            
            {error && <p className="error-message">{error}</p>}

            {isLoading && (
                 <div className="progress-bar-container">
                    <div className="progress-bar-fill" style={{ width: `${progress}%` }}></div>
                    <span className="progress-bar-text">Processando... {Math.round(progress)}%</span>
                </div>
            )}

            {transcription && (
                <div className="result-container">
                    <div className="result-header">
                        <h2>Transcrição</h2>
                        <div className="result-actions">
                            <button className="action-btn" onClick={() => copyToClipboard(transcription)}>Copiar Texto</button>
                            <button className="action-btn" onClick={() => downloadTextAsFile(transcription, `${baseFilename}_transcricao.txt`)}>Baixar Texto</button>
                        </div>
                    </div>
                    <p className="transcription">{transcription}</p>
                </div>
            )}

            {transcription && !isLoading && (
                 <div className="translation-section">
                    <h3>Traduzir Transcrição</h3>
                    <div className="translation-controls">
                        <select 
                            value={translationLanguage} 
                            onChange={(e) => setTranslationLanguage(e.target.value)}
                            aria-label="Selecione o idioma para tradução"
                        >
                            {languages.map(lang => (
                                <option key={lang.code} value={lang.code}>{lang.name}</option>
                            ))}
                        </select>
                        <button className="btn" onClick={handleTranslate} disabled={isTranslating}>
                            {isTranslating ? 'Traduzindo...' : 'Traduzir'}
                        </button>
                    </div>
                    {translationError && <p className="error-message">{translationError}</p>}
                    {isTranslating && <div className="loader" aria-label="Traduzindo"></div>}
                    {translatedText && (
                        <div className="result-container">
                             <div className="result-header">
                                <h2>Tradução</h2>
                                <div className="result-actions">
                                    <button className="action-btn" onClick={() => copyToClipboard(translatedText)}>Copiar Texto</button>
                                    <button className="action-btn" onClick={() => downloadTextAsFile(translatedText, `${baseFilename}_traducao.txt`)}>Baixar Texto</button>
                                </div>
                            </div>
                            <p className="transcription">{translatedText}</p>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

const root = createRoot(document.getElementById('root')!);
root.render(<App />);