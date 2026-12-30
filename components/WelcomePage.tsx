
import React from 'react';
import { RocketLaunchIcon, SparklesIcon } from './icons';

interface WelcomePageProps {
    onEnter: () => void;
}

const WelcomePage: React.FC<WelcomePageProps> = ({ onEnter }) => {
    return (
        <div className="fixed inset-0 bg-brand-bg/90 backdrop-blur-md z-[100] flex items-center justify-center p-4 font-sans text-brand-text relative">
            <div className="absolute top-4 left-4 flex flex-col items-start gap-2">
                <img 
                    src="https://upload.wikimedia.org/wikipedia/commons/6/69/US_Foods_logo.svg" 
                    alt="US Foods Logo" 
                    className="h-12 w-auto object-contain bg-white/90 rounded p-1"
                />
                <span className="bg-brand-blue text-white text-xs font-bold px-3 py-1 rounded-md shadow-lg">
                    BETA
                </span>
            </div>
            <div className="w-full max-w-3xl bg-brand-surface/80 border border-brand-text/10 rounded-2xl shadow-2xl p-8 md:p-12 animate-fade-in">
                <header className="text-center mb-8">
                    <h1 className="text-3xl md:text-4xl font-bold text-brand-text font-serif leading-tight">
                        A Warm Greeting, Friends!
                    </h1>
                    <p className="text-lg md:text-xl text-brand-text-muted mt-2">
                        I am Captain Culinary, and this is our multi-purpose Inventory app.
                    </p>
                    <p className="text-2xl md:text-3xl font-bold text-brand-accent font-serif mt-2 animate-pulse">
                        Yes, It's a BEAST!
                    </p>
                </header>

                <div className="space-y-6 text-center text-brand-text/90">
                    <p>
                        We've cooked up a powerful tool to take the headache out of inventory. Here’s a taste of how it works:
                    </p>

                    <div className="grid md:grid-cols-2 gap-6 text-left pt-4">
                        <div className="bg-black/20 p-4 rounded-lg border border-brand-text/10">
                            <h3 className="font-bold font-serif text-brand-accent mb-2 flex items-center gap-2"><SparklesIcon className="w-5 h-5" /> Instant AI Data Entry</h3>
                            <p className="text-sm text-brand-text-muted">Speak, type, or upload an image of your shelves or invoices. Our AI instantly digitizes and prices your stock.</p>
                        </div>
                        <div className="bg-black/20 p-4 rounded-lg border border-brand-text/10">
                            <h3 className="font-bold font-serif text-brand-accent mb-2 flex items-center gap-2"><RocketLaunchIcon className="w-5 h-5" /> Powerful Management</h3>
                            <p className="text-sm text-brand-text-muted">Effortlessly search, sort, filter, and edit your inventory. Get deep analytics, chat with an AI assistant, and export your data in any format.</p>
                        </div>
                    </div>
                </div>

                <div className="text-center mt-10">
                    <h3 className="font-semibold font-serif text-brand-text-muted tracking-wider">UPCOMING ADVANCEMENTS</h3>
                    <p className="text-sm text-brand-text-muted/70 mt-2">
                        Predictive ordering, deeper POS integrations, and lightning-fast mobile scanning are just around the corner.
                    </p>
                </div>

                <div className="mt-10 flex justify-center">
                    <button
                        onClick={onEnter}
                        className="bg-brand-accent hover:bg-brand-accent-hover text-white font-bold text-lg py-3 px-10 rounded-lg shadow-lg transition-transform transform hover:scale-105"
                    >
                        Unleash the Beast
                    </button>
                </div>
            </div>
            {/* Add a simple fade-in animation */}
            <style>
                {`
                @keyframes fade-in {
                    from { opacity: 0; transform: scale(0.95); }
                    to { opacity: 1; transform: scale(1); }
                }
                .animate-fade-in {
                    animation: fade-in 0.5s ease-out forwards;
                }
                `}
            </style>
        </div>
    );
};

export default WelcomePage;
