/* global Buffer */
import fs from 'fs';
import { jsPDF } from 'jspdf';

// Comprehensive training material including user-facing and developer sections
const guideText = `Attendance & Leave Management System



User Training Material
----------------------

1. Overview
   - This application allows employees to check in/out, submit leave requests, and track timesheets.
   - Admins can view/manage all attendance and leave data, assign roles, and generate reports.

2. Login & Authentication
   - All users sign in using email/password on the /login page.
   - New users are automatically added to the Firestore 'users' collection with role 'employee'.
   - Admin accounts must be created by another admin by assigning the 'admin' role or manually in Firestore.

3. Dashboard
   - Employees see today's attendance status and upcoming leaves.
   - Admins see total present today, pending leave requests, and links to reports.

4. Attendance Page
   - Employees can check in when arriving and check out when leaving. The button updates according to current status.
   - Weekly timesheet grid allows entering hours per task per day, and saving to Firestore.
   - Admins can view a full table of attendance records for all users.

5. Leave Management
   - Employees request new leave, specifying type, dates and reason.
   - Pending requests can be deleted before approval.
   - Admins can view all leaves (toggle 'View All Employee Leaves'), approve/reject, and delete if needed.
   - Admins also manage an employee directory, create employee profiles, and assign roles.

6. Reports
   - Admins select a month to load attendance data.
   - A summary table shows % presence, total hours, avg hours, and overtime per employee.
   - Export summary as CSV for offline review.

Developer Training Material
---------------------------

A. Project Setup (Front-End)
   1. Clone the repository and run \`npm install\`.
   2. Configure Firebase by copying your config into \`src/firebase.js\` or env variables.
   3. Start local server: \`npm run dev\` (Vite will serve on port 5173/5174 automatically).
   4. Code is written in React 19 with Tailwind CSS and Vite; lint with \`npm run lint\`.

B. Folder Structure
   - \`src/\` contains React components/pages.
     - \`components/\` reusable UI pieces (Navbar, ProtectedRoute).
     - \`context/\` contains AuthContext which handles Auth and role fetching.
     - \`pages/\` each route corresponds to a page: Dashboard, Attendance, LeaveManagement, Reports, Login.
   - \`firebase.js\` initializes Firebase app and exports \`auth\`/\`db\`.
   - \`firestore.rules\` & \`firestore.indexes.json\` define security and indexes.
   - \`scripts/\` contains helper scripts, including \`generateUserGuide.js\`.

C. Back-End / Firestore Rules
   - Users collection tracked by AuthContext; each user doc stores role, email, and timestamps.
   - \`attendance\`, \`leave_requests\`, \`timesheets\` collections store data; rules restrict writes to owner or admin.
   - Example rule: \`allow write: if request.auth.uid == resource.data.uid;\` (plus admin checks).
   - Deploy rules with \`firebase deploy --only firestore:rules\`.
   - Add indexes via \`firebase deploy --only firestore:indexes\`.

D. API & Data Flow
   - Front-end uses Firebase Web SDK (v12) to read/write Firestore directly; no separate server.
   - Auth state managed by \`onAuthStateChanged\` in AuthContext; role fetched with \`getDoc\`.
   - CRUD operations performed using \`addDoc\`, \`updateDoc\`, \`deleteDoc\` helpers.


`;

// generate PDF
const doc = new jsPDF({unit:'pt', format:'letter'});
const lines = guideText.split('\n');
let y = 40;
doc.setFontSize(12);
for (const line of lines) {
    doc.text(line, 40, y);
    y += 14;
    if (y > 750) {
        doc.addPage();
        y = 40;
    }
}

const pdfData = doc.output('arraybuffer');
fs.writeFileSync('USER_GUIDE.pdf', Buffer.from(pdfData));
console.log('USER_GUIDE.pdf created');
