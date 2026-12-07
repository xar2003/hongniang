export interface PublicFormState {
  fullName: string;
  gender: '' | 'male' | 'female';
  phone: string;
  wechat: string;
  idCard: string;
  birthYear: string | number;
  birthDate: string;
  maritalStatus: string;
  heightCm: string | number;
  weightKg: string | number;
  education: string;
  occupation: string;
  annualIncome: string;
  city: string;
  partnerExpectation: string;
  clientPassword: string;
  clientEmail: string;
  soulMbti: string;
  soulHobbies: string[];
  soulLovePace: string;
  captchaCode: string;
  privacyAccepted: boolean;
}
