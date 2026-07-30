import React, { useEffect, useState, useCallback, useRef } from 'react';
import confetti from 'canvas-confetti';
import { motion, AnimatePresence } from 'motion/react';
import { Heart, Globe2, Sparkles, Volume2, VolumeX, ImagePlus, PawPrint } from 'lucide-react';
import type {ClickResponse, StreamData} from '../shared/types';
import WorldMap from './components/Map';
import {MapEvent} from './types';

// Array of fun cute phrases for Speech Synthesis
const PHRASES = ["Meow!", "Purr...", "Yay!", "Happy!", "More!", "Pet me!", "Bloop!"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isStreamData(value: unknown): value is StreamData {
  if (
    !isRecord(value) ||
    typeof value.globalClicks !== 'number' ||
    !Number.isFinite(value.globalClicks)
  ) {
    return false;
  }

  if (value.type === 'init') {
    return true;
  }

  return (
    value.type === 'click' &&
    typeof value.eventId === 'string' &&
    value.count === 1 &&
    typeof value.lat === 'number' &&
    Number.isFinite(value.lat) &&
    typeof value.lng === 'number' &&
    Number.isFinite(value.lng)
  );
}

function isClickResponse(value: unknown): value is ClickResponse {
  return (
    isRecord(value) &&
    value.success === true &&
    typeof value.globalClicks === 'number' &&
    Number.isFinite(value.globalClicks)
  );
}

export default function App() {
  const [globalClicks, setGlobalClicks] = useState<number>(0);
  const [localAffection, setLocalAffection] = useState<number>(0);
  const [level, setLevel] = useState<number>(1);
  const [mapEvents, setMapEvents] = useState<MapEvent[]>([]);
  const [floatingTexts, setFloatingTexts] = useState<{id: string, x: number, y: number, text: string}[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [customPetImage, setCustomPetImage] = useState<string | null>(null);
  const [myPetGlobalClicks, setMyPetGlobalClicks] = useState<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Approximate user location for map
  const myLocation = useRef({
    lat: (Math.random() - 0.5) * 80,
    lng: (Math.random() - 0.5) * 360,
  });

  // Keep the global state synchronized over a hibernatable Worker WebSocket.
  useEffect(() => {
    let socket: WebSocket | null = null;
    let retryTimer: number | undefined;
    let retryAttempt = 0;
    let disposed = false;

    const connect = () => {
      const streamUrl = new URL('/api/stream', window.location.href);
      streamUrl.protocol = streamUrl.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(streamUrl);

      socket.addEventListener('open', () => {
        retryAttempt = 0;
      });

      socket.addEventListener('message', (event) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(String(event.data));
        } catch {
          console.warn('Ignored malformed real-time message');
          return;
        }

        if (!isStreamData(parsed)) {
          console.warn('Ignored invalid real-time message');
          return;
        }

        setGlobalClicks((current) =>
          Math.max(current, parsed.globalClicks),
        );

        if (parsed.type === 'click') {
          const newEvent: MapEvent = {
            id: parsed.eventId,
            lat: parsed.lat,
            lng: parsed.lng,
            timestamp: Date.now(),
            isLocal: false,
          };

          setMapEvents((current) => {
            if (current.some((mapEvent) => mapEvent.id === parsed.eventId)) {
              return current;
            }
            return [...current.slice(-20), newEvent];
          });
        }
      });

      socket.addEventListener('close', () => {
        if (disposed) {
          return;
        }

        const retryDelay = Math.min(1_000 * 2 ** retryAttempt, 15_000);
        retryAttempt += 1;
        retryTimer = window.setTimeout(connect, retryDelay);
      });

      socket.addEventListener('error', () => {
        socket?.close();
      });
    };

    connect();

    return () => {
      disposed = true;
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
      }
      socket?.close();
    };
  }, []);

  // Cleanup old map events
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      setMapEvents(prev => prev.filter(e => now - e.timestamp < 2000));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Cleanup floating texts
  useEffect(() => {
    if (floatingTexts.length > 0) {
      const timeout = setTimeout(() => {
        setFloatingTexts(prev => prev.slice(1));
      }, 1000);
      return () => clearTimeout(timeout);
    }
  }, [floatingTexts]);

  const triggerSound = useCallback(() => {
    if (!soundEnabled) return;
    try {
      const speechSynthesisApi: SpeechSynthesis | undefined =
        window.speechSynthesis;
      if (speechSynthesisApi) {
        speechSynthesisApi.cancel();
        
        const text = PHRASES[Math.floor(Math.random() * PHRASES.length)];
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.pitch = 1.5 + Math.random() * 0.5;
        utterance.rate = 1.2;
        utterance.volume = 0.5;
        speechSynthesisApi.speak(utterance);
      } else {
        const audioWindow = window as Window &
          typeof globalThis & {
            webkitAudioContext?: typeof AudioContext;
          };
        const BrowserAudioContext =
          audioWindow.AudioContext ?? audioWindow.webkitAudioContext;
        if (!BrowserAudioContext) {
          return;
        }
        const ctx = new BrowserAudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600 + Math.random() * 400, ctx.currentTime);
        gain.gain.setValueAtTime(0.1, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
        osc.start();
        osc.stop(ctx.currentTime + 0.1);
      }
    } catch (e) {
      console.warn("Audio error", e);
    }
  }, [soundEnabled]);

  const handlePet = (e: React.MouseEvent | React.TouchEvent) => {
    triggerSound();
    const eventId = crypto.randomUUID();

    let clientX, clientY;
    if ('touches' in e) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = (e as React.MouseEvent).clientX;
      clientY = (e as React.MouseEvent).clientY;
    }

    const newFloat = {
      id: eventId,
      x: clientX - 20 + Math.random() * 40,
      y: clientY - 40,
      text: '+1'
    };
    setFloatingTexts(prev => [...prev, newFloat]);

    setMyPetGlobalClicks(prev => prev + 1);

    setLocalAffection(prev => {
      const next = prev + (Math.floor(Math.random() * 3) + 2);
      if (next >= 100) {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#ffb7b2', '#ff9a9e', '#fecfef']
        });
        setLevel(l => l + 1);
        return 0;
      }
      return next;
    });

    void fetch('/api/click', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        eventId,
        count: 1, 
        lat: myLocation.current.lat, 
        lng: myLocation.current.lng 
      })
    })
      .then(async (response) => {
        const data: unknown = await response.json();
        if (!response.ok || !isClickResponse(data)) {
          throw new Error(`Click sync failed with status ${response.status}`);
        }
        setGlobalClicks((current) => Math.max(current, data.globalClicks));
      })
      .catch(err => console.error("Failed to sync click", err));

    setMapEvents(prev => [...prev.slice(-20), {
      id: eventId,
      lat: myLocation.current.lat,
      lng: myLocation.current.lng,
      timestamp: Date.now(),
      isLocal: true
    }]);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setCustomPetImage(reader.result as string);
        setMyPetGlobalClicks(0); // Reset custom pet clicks on new upload
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-pink-500/30 overflow-x-hidden flex flex-col">
      <header className="p-6 w-full max-w-5xl mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-pink-500/20 rounded-2xl text-pink-400">
            <Heart className="w-6 h-6 fill-pink-500/50" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">Pet Clicker</h1>
            <p className="text-sm text-slate-400 font-medium tracking-wide">LEVEL {level}</p>
          </div>
        </div>
        
        <div className="flex items-center gap-6">
          <button 
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="p-3 rounded-full hover:bg-slate-800 transition-colors text-slate-400 hover:text-white"
            title="Toggle Sound"
          >
            {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </button>
          <div className="flex flex-col items-end">
            <span className="text-sm text-slate-400 font-medium uppercase tracking-wider flex items-center gap-1.5">
              <Globe2 className="w-4 h-4" /> Global Pets
            </span>
            <span className="text-3xl font-black bg-gradient-to-r from-sky-400 to-indigo-400 bg-clip-text text-transparent tabular-nums">
              {globalClicks.toLocaleString()}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-6 gap-12 relative z-10">
        <AnimatePresence>
          {floatingTexts.map((float) => (
            <motion.div
              key={float.id}
              initial={{ opacity: 1, y: float.y, x: float.x, scale: 0.5 }}
              animate={{ opacity: 0, y: float.y - 100, scale: 1.5 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.8, ease: "easeOut" }}
              className="fixed pointer-events-none text-2xl font-black text-pink-400 z-50 drop-shadow-md"
              style={{ left: 0, top: 0 }}
            >
              {float.text}
            </motion.div>
          ))}
        </AnimatePresence>

        <div className="relative group">
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.9, rotate: -5 }}
            onClick={handlePet}
            className="text-[160px] leading-none select-none relative z-10 drop-shadow-2xl transition-transform cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-pink-500 rounded-full w-48 h-48 flex items-center justify-center bg-slate-800/50 overflow-hidden border-4 border-slate-700/50 group-hover:border-pink-500/50"
            aria-label="Pet the cute animal"
          >
            {customPetImage ? (
              <img src={customPetImage} alt="My Pet" className="w-full h-full object-cover" draggable={false} />
            ) : (
              <span>🐱</span>
            )}
          </motion.button>
          
          <div className="absolute inset-0 bg-pink-500/20 blur-[100px] rounded-full z-0 group-hover:bg-pink-500/30 transition-colors duration-500" />
        </div>

        <div className="flex gap-4 z-10">
          <input 
            type="file" 
            accept="image/*" 
            ref={fileInputRef} 
            onChange={handleImageUpload} 
            className="hidden" 
          />
          <button 
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-full text-sm font-medium transition-colors"
          >
            <ImagePlus className="w-4 h-4" />
            Upload Your Pet
          </button>
        </div>

        <div className="w-full max-w-md flex flex-col gap-6 z-10">
          <div className="flex flex-col gap-2">
            <div className="flex justify-between items-end text-sm font-semibold">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-pink-400" /> Affection
              </span>
              <span className="text-pink-400">{localAffection}%</span>
            </div>
            <div className="h-4 w-full bg-slate-800 rounded-full overflow-hidden p-0.5 border border-white/5 shadow-inner">
              <motion.div 
                className="h-full bg-gradient-to-r from-pink-500 to-rose-400 rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${localAffection}%` }}
                transition={{ type: 'spring', bounce: 0, duration: 0.5 }}
              />
            </div>
          </div>
          
          {customPetImage && (
            <div className="flex flex-col items-center justify-center p-4 bg-slate-900/50 rounded-2xl border border-pink-500/20">
              <span className="text-sm text-slate-400 font-medium uppercase tracking-wider flex items-center gap-2 mb-1">
                <PawPrint className="w-4 h-4 text-pink-500" /> Your Pet's Local Pets
              </span>
              <span className="text-4xl font-black bg-gradient-to-r from-pink-400 to-rose-400 bg-clip-text text-transparent tabular-nums">
                {myPetGlobalClicks.toLocaleString()}
              </span>
            </div>
          )}
        </div>
      </main>

      <section className="w-full p-6 mt-auto pb-12">
        <WorldMap events={mapEvents} />
      </section>
    </div>
  );
}
