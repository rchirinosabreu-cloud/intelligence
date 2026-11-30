import React from 'react';
import Select from '@/components/ui/Select';
import { BrainDatePicker } from '@/components/ui/BrainDatePicker';
import { Award, Check, Key, Loader2, Target, TrendingUp } from '@/components/ui/icons';

export default function ProfileFeedbackForm({ feedback, onChange, onSubmit, onCancel, saving }) {
    return (
        <form onSubmit={onSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                    <label className="text-xs font-medium text-zinc-500">Tipo de Sesión</label>
                    <Select
                        value={feedback.type}
                        onChange={e => onChange({...feedback, type: e.target.value})}
                        className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all dark:text-white"
                    >
                        <option value="ESCRITO">📝 Feedback Escrito</option>
                        <option value="UNO_A_UNO">🤝 Sesión 1-on-1</option>
                    </Select>
                </div>
                <div className="space-y-2">
                    <label className="text-xs font-medium text-zinc-500">Fecha de la Sesión</label>
                    <BrainDatePicker
                        ariaLabel="Fecha de la sesión"
                        value={feedback.date}
                        onChange={value => onChange({...feedback, date: value})}
                        className="px-4 py-3"
                    />
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                    <label className="text-xs font-medium text-zinc-500 flex items-center gap-2">
                        <Award className="w-3.5 h-3.5 text-emerald-500" /> Fortalezas y Logros
                    </label>
                    <textarea
                        rows={4}
                        required
                        value={feedback.strengths}
                        onChange={e => onChange({...feedback, strengths: e.target.value})}
                        placeholder="¿Qué hizo bien el colaborador este mes?"
                        className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all dark:text-white resize-none"
                    />
                </div>
                <div className="space-y-2">
                    <label className="text-xs font-medium text-zinc-500 flex items-center gap-2">
                        <TrendingUp className="w-3.5 h-3.5 text-amber-500" /> Áreas de Mejora
                    </label>
                    <textarea
                        rows={4}
                        required
                        value={feedback.improvementAreas}
                        onChange={e => onChange({...feedback, improvementAreas: e.target.value})}
                        placeholder="¿En qué competencias debe enfocarse para crecer?"
                        className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all dark:text-white resize-none"
                    />
                </div>
            </div>

            <div className="space-y-2">
                <label className="text-xs font-medium text-zinc-500 flex items-center gap-2">
                    <Target className="w-3.5 h-3.5 text-primary" /> Acuerdos y Siguientes Pasos
                </label>
                <textarea
                    rows={3}
                    required
                    value={feedback.actionItems}
                    onChange={e => onChange({...feedback, actionItems: e.target.value})}
                    placeholder="Compromisos concretos para el próximo periodo..."
                    className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all dark:text-white resize-none"
                />
            </div>

            <div className="space-y-2">
                <label className="text-xs font-medium text-zinc-500 flex items-center gap-2">
                    <Key className="w-3.5 h-3.5 text-zinc-400" /> Nota Privada (Solo Admins)
                </label>
                <textarea
                    rows={2}
                    value={feedback.privateNote}
                    onChange={e => onChange({...feedback, privateNote: e.target.value})}
                    placeholder="Notas internas que el colaborador no verá..."
                    className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all dark:text-white resize-none"
                />
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                <button
                    type="button"
                    onClick={onCancel}
                    className="px-6 py-3 rounded-xl font-bold text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-all"
                >
                    Cancelar
                </button>
                <button
                    type="submit"
                    disabled={saving}
                    className="bg-primary text-white px-8 py-3 rounded-xl font-bold text-sm shadow-lg shadow-primary/20 flex items-center gap-2"
                >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    Guardar Registro
                </button>
            </div>
        </form>
    );
}
