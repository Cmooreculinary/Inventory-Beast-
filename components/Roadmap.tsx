
import React from 'react';
import { RocketLaunchIcon } from './icons';

const Roadmap: React.FC = () => {
    return (
        <div className="flex flex-col h-full bg-brand-surface/20 border border-brand-text/10 rounded-lg p-4 overflow-y-auto">
            <div className="flex items-center gap-3 mb-4">
                <RocketLaunchIcon className="w-8 h-8 text-brand-accent" />
                <div>
                    <h2 className="text-lg font-bold text-brand-text font-serif">Future Roadmap</h2>
                    <p className="text-sm text-brand-text-muted/80">Our vision for the future of AI Inventory Beast.</p>
                </div>
            </div>

            <div className="prose prose-invert prose-sm max-w-none prose-p:text-brand-text prose-headings:text-brand-text prose-strong:text-brand-text prose-li:text-brand-text-muted prose-headings:font-serif">
                <h3>Strengthen Core Infrastructure</h3>
                <ul>
                    <li>Enhance database performance optimization</li>
                    <li>Expand integration capabilities with more POS and equipment systems</li>
                    <li>Implement more robust security and compliance features</li>
                </ul>

                <h3>Develop Advanced Predictive Capabilities</h3>
                <ul>
                    <li>Enhance AI models to predict not just quantities needed but optimal purchase timing</li>
                    <li>Implement automated scenario planning for menu changes or special events</li>
                    <li>Add machine learning that adapts to each restaurant's unique patterns</li>
                </ul>

                <h3>Improve Operational Workflow</h3>
                <ul>
                    <li>Streamline mobile experiences for in-kitchen inventory management</li>
                    <li>Add offline capabilities with synchronization when connectivity returns</li>
                    <li>Implement computer vision for rapid inventory counting via smartphone cameras</li>
                </ul>
            </div>
        </div>
    );
};

export default Roadmap;
