// EcoBite legal pages (v1.2).
// DRAFT TEXT for a student project. Not legal advice: have it reviewed (e.g. by USM's legal
// office or your supervisor) before EcoBite takes real payments or launches publicly.
// Replace [EcoBite team email] with the team's real contact address.

export type LegalDocId = 'terms' | 'agreement' | 'disclaimer' | 'refund' | 'privacy';

export interface LegalSection {
    heading: string;
    body: string[];
}

export interface LegalDoc {
    id: LegalDocId;
    title: string;
    summary: string;
    updated: string;
    sections: LegalSection[];
}

export const LEGAL_CONTACT = '[EcoBite team email]';
export const LEGAL_UPDATED = '19 December 2026';

export const LEGAL_DOCS: LegalDoc[] = [
    {
        id: 'terms',
        title: 'Terms & Conditions',
        summary: 'The rules for using EcoBite, subscriptions, rewards and Pay Forward.',
        updated: LEGAL_UPDATED,
        sections: [
            {
                heading: '1. About EcoBite',
                body: [
                    'EcoBite is a student project (CAT304, Universiti Sains Malaysia) that connects USM cafeteria vendors and event organisers with USM students to redistribute surplus food at a discount or for free.',
                    'By creating an account or using the app, you agree to these Terms & Conditions, the User Agreement, the Disclaimer, the Refund Policy and the Privacy Notice.',
                ],
            },
            {
                heading: '2. Accounts',
                body: [
                    'Student accounts must use a valid @student.usm.my email address. You are responsible for keeping your login details private and for all activity on your account.',
                    'Vendor accounts must belong to a real stall or event organiser and must keep their stall profile accurate.',
                ],
            },
            {
                heading: '3. Student subscription',
                body: [
                    'An active EcoBite subscription is needed to reserve surplus food. The standard price is RM 1.00 per month or RM 10.00 per year, unless a different price is shown in the app.',
                    'EcoBite may offer festival discounts (for example during Chinese New Year, Hari Raya Aidilfitri, Deepavali or Christmas). The price shown at checkout is the price you pay.',
                    'A subscription gives you the chance to reserve surplus food. It does not guarantee that food will be available, because surplus depends on what vendors have left each day.',
                    'A new subscription bought while one is still active starts when the current one ends. Subscriptions do not renew automatically.',
                    'Subscription income is used to run and maintain EcoBite and to fund rewards for students.',
                ],
            },
            {
                heading: '4. Reservations and pickup',
                body: [
                    'A reservation holds a portion for a limited pickup time shown on your pass. If you do not collect it in time, the reservation expires and the portion is released to other students.',
                    'You pay the vendor the listed price at the counter unless the meal is shown as free or covered by Pay Forward.',
                    'Please cancel reservations you cannot collect, so the food reaches someone else.',
                ],
            },
            {
                heading: '5. Eco-points and rewards',
                body: [
                    'Eco-points are earned for verified pickups and bonuses such as bringing your own container. Points have no cash value, cannot be transferred or sold, and may be adjusted if they were awarded by mistake or through misuse.',
                    'Reward vouchers are shown as a QR code and can be used once at the collection point stated on the voucher. Vouchers may expire.',
                ],
            },
            {
                heading: '6. Pay Forward donations',
                body: [
                    'Pay Forward donations go into a shared pool. On Pay Forward Day (normally the last day of each month, or another day in the last week of the month announced in the app), paid meals reserved that day are covered by the pool until it runs out.',
                    'Vendors are still paid for covered meals from the pool. Donations are voluntary, are not refundable, and are not tax-deductible.',
                    'Covering a meal is first come, first served and depends on the money left in the pool.',
                ],
            },
            {
                heading: '7. Payments in this version',
                body: [
                    'This version of EcoBite uses DEMO payments for testing: no real money is charged or moved. Real payments, if introduced later, will go through a licensed payment provider, and these terms will be updated.',
                ],
            },
            {
                heading: '8. Suspension and termination',
                body: [
                    'EcoBite may suspend or close accounts that break these terms, misuse reservations, abuse rewards, or harm other users. Vendor stalls may be suspended under the demerit point system after upheld food-quality complaints, or put on hold while several complaints are reviewed. A closed stall can appeal in the Drop tab, and again 3 days after a rejection. Tapau Buddy: if your buddy reports that you did not collect your meal, you have 24 hours to give a reason. The buddy can accept or dispute it, and an admin decides disputes. A missed handover without an accepted reason is an offence, and so is failing to deliver a meal you collected for someone. After an offence you cannot reserve any food for 3 days, or 7 days for a second offence, and a third suspends your account. You can appeal a suspension in the Pass tab. An admin reviews your explanation and history, and either reinstates the account or rejects the appeal with a reason. After a rejection you can appeal again in 3 days. If you owe a buddy for a meal, you must pay it back first, and the days are counted from when the buddy confirms the payment. Smaller problems, such as a handover QR that nobody scanned or a second accepted reason within 30 days, give a warning, and two warnings count as one offence. Each warning removes 10 eco-points and each offence removes 20. Offences and warnings expire after 90 days.',
                ],
            },
            {
                heading: '9. Changes and governing law',
                body: [
                    'We may update these terms. Material changes will be shown in the app. Continuing to use EcoBite after a change means you accept the updated terms.',
                    'These terms are governed by the laws of Malaysia.',
                    `Questions: ${LEGAL_CONTACT}`,
                ],
            },
        ],
    },
    {
        id: 'agreement',
        title: 'User Agreement',
        summary: 'How we expect students and vendors to behave on EcoBite.',
        updated: LEGAL_UPDATED,
        sections: [
            {
                heading: 'Students agree to',
                body: [
                    'Reserve only food they intend to collect, and cancel when plans change.',
                    'Collect within the pickup time and show their own pass, not someone else\'s.',
                    'Check allergen and dietary information before eating, and report genuine food-quality problems honestly.',
                    'Not resell surplus food or reward vouchers, and not create multiple accounts.',
                ],
            },
            {
                heading: 'Vendors agree to',
                body: [
                    'List only food that is safe to eat, held at a safe temperature, and correctly described, including allergens and Halal status.',
                    'Complete the safety checklist honestly before every listing.',
                    'Honour reservations, vouchers and Pay Forward coverage shown in the app.',
                    'Accept that upheld complaints add demerit points and may lead to suspension.',
                ],
            },
            {
                heading: 'Everyone agrees to',
                body: [
                    'Treat other users and EcoBite staff with respect.',
                    'Not try to cheat the points, reward, subscription or refund systems, or interfere with the app.',
                    'Follow USM rules and Malaysian law while using EcoBite.',
                ],
            },
        ],
    },
    {
        id: 'disclaimer',
        title: 'Disclaimer',
        summary: 'Important limits on what EcoBite is responsible for.',
        updated: LEGAL_UPDATED,
        sections: [
            {
                heading: 'Food safety',
                body: [
                    'Food listed on EcoBite is prepared and handled by the vendor, not by EcoBite. Vendors confirm a safety checklist, but EcoBite does not inspect food and cannot guarantee its quality or safety.',
                    'Allergen and dietary information (including Halal) is provided by vendors. If you have a severe allergy, check with the vendor before eating. If you feel unwell after eating, stop eating and seek medical help, then report the problem in the app.',
                ],
            },
            {
                heading: 'Availability',
                body: [
                    'Surplus food is limited and can sell out quickly. EcoBite does not promise that any particular food, quantity or time will be available. A subscription does not guarantee a meal; see the Refund Policy for the zero-meal refund.',
                ],
            },
            {
                heading: 'Environmental figures',
                body: [
                    'CO₂e savings, food-rescued weights and real-world equivalents are estimates based on average factors, for awareness only.',
                ],
            },
            {
                heading: 'Service',
                body: [
                    'EcoBite is a student project provided "as is". It may change, have errors, or be unavailable at times. To the extent allowed by Malaysian law, EcoBite and its team are not liable for indirect losses arising from use of the app.',
                ],
            },
        ],
    },
    {
        id: 'refund',
        title: 'Refund Policy',
        summary: 'When you can get your subscription fee back.',
        updated: LEGAL_UPDATED,
        sections: [
            {
                heading: 'Zero-meal refund',
                body: [
                    'If you did not collect even one meal during a whole subscription period (for example because food sold out before you could reserve), you can apply for a refund of that subscription\'s fee.',
                    '"Collected" means a reservation that a vendor scanned and verified as picked up. Expired or cancelled reservations do not count as collected.',
                ],
            },
            {
                heading: 'How to apply',
                body: [
                    'Open the Plan tab, find the subscription under History, and tap "Request refund". You can apply after the subscription period ends, and within 14 days of its end date.',
                    'Tell us briefly why you could not collect any food. One request per subscription.',
                ],
            },
            {
                heading: 'Review',
                body: [
                    'An EcoBite admin checks your pickup history and approves or denies the request. You will see the result and any note in the app. Approved refunds are returned to the original payment method (in this demo version, no real money moves).',
                    'Requests may be denied if a meal was collected in the period, the request is late, or there are signs of misuse.',
                ],
            },
            {
                heading: 'Not refundable',
                body: [
                    'Partial periods after any meal was collected, Pay Forward donations, eco-points and reward vouchers are not refundable.',
                ],
            },
        ],
    },
    {
        id: 'privacy',
        title: 'Privacy Notice',
        summary: 'What personal data we collect and why (PDPA 2010).',
        updated: LEGAL_UPDATED,
        sections: [
            {
                heading: 'What we collect',
                body: [
                    'Account details (name, USM email, role, desasiswa), food preferences and allergies you choose to add, reservations and pickups, eco-points and rewards, subscription and donation records, reports and ratings you submit, Tapau Buddy chat messages, and vendor stall details.',
                ],
            },
            {
                heading: 'Why we use it',
                body: [
                    'To run the service: show suitable food, warn about allergens, verify pickups, award points, process subscriptions, refunds and Pay Forward, review food-safety reports, and produce anonymous statistics such as the Desasiswa leaderboard (individual students are never ranked).',
                ],
            },
            {
                heading: 'Sharing',
                body: [
                    'Vendors see the reservation details needed to hand over food. They also see your star ratings and comments, but without your name; other students only see a stall\'s average rating. Admins see what they need to review reports, refunds and payouts. We do not sell personal data. Data is stored with our database provider (Supabase). Tapau Buddy chats are visible to the people in that run, and to an admin if a handover is disputed.',
                ],
            },
            {
                heading: 'Your rights',
                body: [
                    'Under Malaysia\'s Personal Data Protection Act 2010, you may ask to access or correct your personal data, or to delete your account. Contact us at ' + LEGAL_CONTACT + '.',
                ],
            },
        ],
    },
];

export function getLegalDoc(id: LegalDocId): LegalDoc {
    return LEGAL_DOCS.find((d) => d.id === id)!;
}
