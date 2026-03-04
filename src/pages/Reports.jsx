import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import { collection, query, where, getDocs, orderBy } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { FileDown, Download, BarChart2 } from 'lucide-react';
import { format, parseISO, endOfMonth, eachDayOfInterval, isWeekend, differenceInMinutes } from 'date-fns';

const Reports = () => {
    const { currentUser } = useAuth();
    const [month, setMonth] = useState(format(new Date(), 'yyyy-MM'));
    const [attendanceRecords, setAttendanceRecords] = useState([]);
    // employee list may optionally be used for name lookup (unused currently)
    // const [employees, setEmployees] = useState([]);
    //const [loading, setLoading] = useState(false);

    // employee loading removed (not used in stats)
    // useEffect(() => {
    //     const loadEmployees = async () => {
    //         try {
    //             const empQ = query(collection(db, 'employees'), orderBy('createdAt', 'desc'));
    //             const snap = await getDocs(empQ);
    //             if (!snap.empty) {
    //                 setEmployees(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    //             }
    //         } catch (err) {
    //             console.warn('Failed loading employees:', err);
    //         }
    //     };
    //     loadEmployees();
    // }, []);

    const workdaysInMonth = useMemo(() => {
        const start = parseISO(`${month}-01`);
        const end = endOfMonth(start);
        const days = eachDayOfInterval({ start, end }).filter(d => !isWeekend(d));
        return days.length;
    }, [month]);

    const fetchMonthlyAttendance = async () => {
        if (!currentUser) return;
        //setLoading(true);
        try {
            const startStr = `${month}-01`;
            const endStr = `${month}-31`;
            const q = query(
                collection(db, 'attendance'),
                where('date', '>=', startStr),
                where('date', '<=', endStr),
                orderBy('date', 'asc')
            );
            const snap = await getDocs(q);
            setAttendanceRecords(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        } catch (err) {
            console.error('Failed to fetch attendance', err);
            toast.error('Could not load data');
        } finally {
            //setLoading(false);
        }
    };

    useEffect(() => {
        fetchMonthlyAttendance();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [month, currentUser]);

    const computeStats = () => {
        const map = new Map();
        attendanceRecords.forEach(rec => {
            const key = rec.email || rec.uid;
            if (!map.has(key)) map.set(key, { name: rec.email || rec.uid, stats: { daysPresent: 0, totalMinutes: 0, overtimeMinutes: 0 } });
            const entry = map.get(key);
            if (rec.status === 'present' || rec.checkIn) entry.stats.daysPresent++;
            if (rec.checkIn && rec.checkOut) {
                const inDate = rec.checkIn.toDate ? rec.checkIn.toDate() : new Date(rec.checkIn);
                const outDate = rec.checkOut.toDate ? rec.checkOut.toDate() : new Date(rec.checkOut);
                const mins = Math.max(0, differenceInMinutes(outDate, inDate));
                entry.stats.totalMinutes += mins;
                const officeEnd = new Date(outDate);
                officeEnd.setHours(17,0,0,0);
                if (outDate > officeEnd) entry.stats.overtimeMinutes += Math.max(0, differenceInMinutes(outDate, officeEnd));
            }
        });
        const arr = Array.from(map.values()).map(e => {
            const daysPresent = e.stats.daysPresent;
            const percent = workdaysInMonth>0? (daysPresent/workdaysInMonth)*100:0;
            const totalHours = (e.stats.totalMinutes||0)/60;
            const avgHours = daysPresent>0? totalHours/daysPresent:0;
            const overtimeHours = (e.stats.overtimeMinutes||0)/60;
            return { name: e.name, daysPresent, workdays: workdaysInMonth, percent: Number(percent.toFixed(1)), totalHours: Number(totalHours.toFixed(2)), avgHours: Number(avgHours.toFixed(2)), overtimeHours: Number(overtimeHours.toFixed(2)) };
        });
        arr.sort((a,b)=>b.percent-a.percent||b.totalHours-a.totalHours);
        return arr;
    };

    const stats = computeStats();
    const perfect = stats.filter(s=>s.percent===100);
    const least = stats.slice().sort((a,b)=>a.percent-b.percent)[0];
    const mostOT = stats.slice().sort((a,b)=>b.overtimeHours-a.overtimeHours)[0];
    const mostAvg = stats.slice().sort((a,b)=>b.avgHours-a.avgHours)[0];

    const exportCSV = () => {
        const headers = ['Name','DaysPresent','Workdays','Percent','TotalHours','AvgHours','OvertimeHours'];
        const rows = stats.map(s=>[s.name,s.daysPresent,s.workdays,s.percent,s.totalHours,s.avgHours,s.overtimeHours]);
        const csv = [headers,...rows].map(r=>r.map(c=>`"${c}"`).join(',')).join('\n');
        const blob = new Blob([csv],{type:'text/csv'});
        const url = URL.createObjectURL(blob);
        const a=document.createElement('a');a.href=url;a.download=`summary_${month}.csv`;a.click();URL.revokeObjectURL(url);
    };

    if (!currentUser) return null;

    return (
        <div className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
            <div className="md:flex md:items-center md:justify-between mb-6">
                <div>
                    <h1 className="text-3xl font-bold">HR Reports</h1>
                    <p className="text-sm text-gray-500">Monthly attendance summaries</p>
                </div>
                <div className="flex items-center space-x-3">
                    <input type="month" value={month} onChange={e=>setMonth(e.target.value)} className="border px-2 py-1 rounded" />
                    <button onClick={fetchMonthlyAttendance} className="px-3 py-1 bg-indigo-600 text-white rounded">Load</button>
                    <button onClick={exportCSV} className="px-3 py-1 bg-green-600 text-white rounded">Export CSV</button>
                </div>
            </div>
            {/* summaries and table omitted for brevity here, but include earlier markup */}
            <div className="bg-white shadow rounded-lg p-4">
                <h2 className="text-lg font-medium mb-3">Summary</h2>
                <p>Employees counted: {stats.length}</p>
                <p>Perfect attendance: {perfect.length}</p>
                <p>Least attendance: {least ? `${least.name} (${least.percent}%)` : '-'} </p>
                <p>Most overtime: {mostOT ? `${mostOT.name} (${mostOT.overtimeHours}h)` : '-'} </p>
                <p>Highest avg hours/day: {mostAvg ? `${mostAvg.name} (${mostAvg.avgHours}h)` : '-'} </p>
            </div>
        </div>
    );
};

export default Reports;

