import { ReportDetails, WizardData } from '../../types';

export type Update = (p: Partial<WizardData>) => void;
export type UpdateDetails = (p: Partial<ReportDetails>) => void;
