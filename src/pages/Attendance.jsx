import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import { collection, addDoc, query, where, getDocs, updateDoc, doc, serverTimestamp, orderBy, setDoc, getDoc } from 'firebase/firestore';
import { format, startOfWeek, addDays } from 'date-fns';
import toast from 'react-hot-toast';
import { Clock, LogOut as LogOutIcon, Calendar } from 'lucide-react';

const Attendance = () => {
    const { currentUser, userRole } = useAuth();
    const [attendanceRecords, setAttendanceRecords] = useState([]);
    const [todayRecord, setTodayRecord] = useState(null);
    const [allAttendance, setAllAttendance] = useState([]);
    // Timesheet state
    const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 })); // Monday
    const [weekDates, setWeekDates] = useState([]);
    const [tasks, _setTasks] = useState([
        { id: 'task-1', name: 'Agile Cadences' },
        { id: 'task-2', name: 'Leave Task' },
        { id: 'task-3', name: 'Holiday Task' },
        { id: 'task-4', name: 'Trainings' },
        { id: 'task-5', name: 'Meetings' },
    ]);
    const [timesheet, setTimesheet] = useState({});
    const [saving, setSaving] = useState(false);

    const fetchAttendance = async () => {
        if (!currentUser) return;
        //setLoading(true);
        try {
            // Employee: Fetch own records
            const q = query(
                collection(db, 'attendance'),
                where('uid', '==', currentUser.uid),
                orderBy('date', 'desc')
            );
            const querySnapshot = await getDocs(q);
            const records = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            setAttendanceRecords(records);

            const todayStr = format(new Date(), 'yyyy-MM-dd');
            const today = records.find(r => r.date === todayStr);
            setTodayRecord(today || null);

            // Admin: Fetch all records (Today's default, or last 100)
            if (userRole === 'admin') {
                // For simplicity, just fetching last 50 records overall. 
                // In production, would likely paginate or filter by date.
                const adminQ = query(
                    collection(db, 'attendance'),
                    orderBy('date', 'desc'),
                    // limit(50) // removed limit for demo purposes, but good practice
                );
                const adminSnapshot = await getDocs(adminQ);
                // We might need to join with Users here to get names, but for now we might only have UIDs.
                // Strategies: 
                // 1. Store email/name in attendance record (denormalization - often best for NoSQL)
                // 2. Fetch all users and map.
                // I'll assume we can update attendance creation to store email for better admin view, 
                // or we just display UID/fetch user. For this demo, let's try to fetch user details or just show raw data for now if name is missing.

                // Let's modify the creation to include email, but for existing we might be missing it.
                const allRecords = adminSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                setAllAttendance(allRecords);
            }

        } catch (error) {
            console.error("Error fetching attendance:", error);
            toast.error("Failed to load attendance history");
        } finally {
            //setLoading(false);
        }
    };

    useEffect(() => {
        fetchAttendance();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentUser, userRole]);

    useEffect(() => {
        // build week dates array
        const dates = Array.from({ length: 7 }).map((_, i) => addDays(weekStart, i));
        setWeekDates(dates);
        // load timesheet for week
        loadTimesheet(dates);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [weekStart, currentUser]);

    const timesheetDocId = (uid, startDate) => `${uid}_${startDate}`;

    const loadTimesheet = async (dates) => {
        if (!currentUser) return;
        const startStr = format(dates[0], 'yyyy-MM-dd');
        try {
            const docRef = doc(db, 'timesheets', timesheetDocId(currentUser.uid, startStr));
            const snap = await getDoc(docRef);
            if (snap.exists()) {
                setTimesheet(snap.data().entries || {});
            } else {
                setTimesheet({});
            }
        } catch (error) {
            console.error('Error loading timesheet:', error);
            toast.error('Failed to load timesheet');
        }
    };

    const handleCheckIn = async () => {
        if (!currentUser) return;
        if (todayRecord) {
            toast.error('You have already checked in today');
            return;
        }
        try {
            const todayStr = format(new Date(), 'yyyy-MM-dd');
            await addDoc(collection(db, 'attendance'), {
                uid: currentUser.uid,
                email: currentUser.email, // Store email for display
                date: todayStr,
                checkIn: serverTimestamp(),
                checkOut: null,
                status: 'present'
            });
            toast.success('Checked in successfully!');
            fetchAttendance();
        } catch (error) {
            console.error("Error checking in:", error);
            toast.error("Failed to check in");
        }
    };

    const handleCheckOut = async () => {
        if (!todayRecord) return;
        try {
            const recordRef = doc(db, 'attendance', todayRecord.id);
            await updateDoc(recordRef, {
                checkOut: serverTimestamp()
            });
            toast.success('Checked out successfully!');
            fetchAttendance();
        } catch (error) {
            console.error("Error checking out:", error);
            toast.error("Failed to check out");
        }
    };

    // Timesheet handlers
    const handleHoursChange = (taskId, dateStr, value) => {
        setTimesheet(prev => {
            const next = { ...prev };
            if (!next[taskId]) next[taskId] = {};
            const v = parseFloat(value);
            next[taskId][dateStr] = isNaN(v) ? 0 : v;
            return next;
        });
    };

    const saveTimesheet = async () => {
        if (!currentUser) return;
        setSaving(true);
        const startStr = format(weekDates[0], 'yyyy-MM-dd');
        try {
            const docId = timesheetDocId(currentUser.uid, startStr);
            const docRef = doc(db, 'timesheets', docId);
            //console.log('Saving timesheet:', { uid: currentUser.uid, weekStart: startStr, docId, entries: timesheet });
            
            await setDoc(docRef, {
                uid: currentUser.uid,
                email: currentUser.email,
                weekStart: startStr,
                entries: timesheet,
                updatedAt: serverTimestamp()
            }, { merge: true });
            
            toast.success('Timesheet saved successfully!');
            //console.log('Timesheet saved to Firebase');
        } catch (error) {
            console.error('Error saving timesheet:', error);
            console.error('Error details:', error.message, error.code);
            toast.error(`Failed to save timesheet: ${error.message}`);
        } finally {
            setSaving(false);
        }
    };

    const totalForRow = (taskId) => {
        const row = timesheet[taskId] || {};
        return weekDates.reduce((sum, d) => {
            const key = format(d, 'yyyy-MM-dd');
            return sum + (parseFloat(row[key]) || 0);
        }, 0);
    };

    const totalForDay = (date) => {
        const key = format(date, 'yyyy-MM-dd');
        return tasks.reduce((sum, t) => sum + (parseFloat(timesheet[t.id]?.[key]) || 0), 0);
    };

    const prevWeek = () => setWeekStart(prev => addDays(prev, -7));
    const nextWeek = () => setWeekStart(prev => addDays(prev, 7));

    const formatTime = (timestamp) => {
        if (!timestamp) return '--:--';
        const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
        return format(date, 'h:mm a');
    };

    return (
        <div className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
            <div className="px-4 py-6 sm:px-0">
                <h1 className="text-3xl font-bold text-gray-900 mb-6">Attendance</h1>

                {/* Employee Section */}
                {userRole !== 'admin' && (
                    <>
                        <div className="bg-white overflow-hidden shadow rounded-lg mb-8">
                            <div className="px-4 py-5 sm:p-6 text-center">
                                <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4">
                                    Today's Status: {format(new Date(), 'MMMM d, yyyy')}
                                </h3>

                                {!todayRecord ? (
                                    <button
                                        onClick={handleCheckIn}
                                        className="inline-flex items-center px-6 py-3 border border-transparent text-base font-medium rounded-md shadow-sm text-white bg-green-600 hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500"
                                    >
                                        <Clock className="mr-2 h-5 w-5" />
                                        Check In
                                    </button>
                                ) : !todayRecord.checkOut ? (
                                    <div className="space-y-4">
                                        <p className="text-green-600 font-medium text-lg">
                                            Checked In at {formatTime(todayRecord.checkIn)}
                                        </p>
                                        <button
                                            onClick={handleCheckOut}
                                            className="inline-flex items-center px-6 py-3 border border-transparent text-base font-medium rounded-md shadow-sm text-white bg-red-600 hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500"
                                        >
                                            <LogOutIcon className="mr-2 h-5 w-5" />
                                            Check Out
                                        </button>
                                    </div>
                                ) : (
                                    <div>
                                        <p className="text-gray-600 font-medium">Day Complete</p>
                                        <div className="mt-2 text-sm text-gray-500">
                                            Check In: <span className="font-semibold">{formatTime(todayRecord.checkIn)}</span> •
                                            Check Out: <span className="font-semibold">{formatTime(todayRecord.checkOut)}</span>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Weekly Timesheet */}
                        <div className="bg-white shadow overflow-hidden sm:rounded-lg mb-8 mt-8">
                            <div className="px-4 py-5 sm:px-6 border-b border-gray-200">
                                <div className="flex items-center justify-between mb-4">
                                    <h3 className="text-lg leading-6 font-medium text-gray-900">Weekly Timesheet</h3>
                                    <div className="flex items-center space-x-2">
                                        <button onClick={prevWeek} className="px-3 py-2 bg-gray-200 rounded hover:bg-gray-300">← Prev</button>
                                        <span className="text-sm font-medium text-gray-600 min-w-48 text-center">
                                            {format(weekStart, 'MMM dd')} - {format(addDays(weekStart, 6), 'MMM dd, yyyy')}
                                        </span>
                                        <button onClick={nextWeek} className="px-3 py-2 bg-gray-200 rounded hover:bg-gray-300">Next →</button>
                                    </div>
                                </div>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="min-w-full">
                                    <thead className="bg-gray-50 border-b border-gray-200">
                                        <tr>
                                            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase bg-gray-100 w-32">Task</th>
                                            {weekDates.map((date, i) => (
                                                <th key={i} className="px-2 py-3 text-center text-xs font-medium text-gray-700 bg-gray-50">
                                                    <div className="font-bold">{format(date, 'd')}</div>
                                                    <div className="text-gray-500">{format(date, 'EEE')}</div>
                                                </th>
                                            ))}
                                            <th className="px-4 py-3 text-center text-xs font-medium text-gray-700 bg-blue-50 font-bold">Total</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-200">
                                        {tasks.map(task => (
                                            <tr key={task.id} className="hover:bg-gray-50">
                                                <td className="px-4 py-3 text-sm font-medium text-gray-900 bg-gray-50">{task.name}</td>
                                                {weekDates.map((date, i) => {
                                                    const dateStr = format(date, 'yyyy-MM-dd');
                                                    const value = timesheet[task.id]?.[dateStr] || '';
                                                    return (
                                                        <td key={i} className="px-2 py-3 text-center">
                                                            <input
                                                                type="number"
                                                                step="0.5"
                                                                min="0"
                                                                max="24"
                                                                value={value}
                                                                onChange={(e) => handleHoursChange(task.id, dateStr, e.target.value)}
                                                                className="w-12 px-2 py-1 border border-gray-300 rounded text-sm text-center focus:ring-indigo-500 focus:border-indigo-500"
                                                                placeholder="0"
                                                            />
                                                        </td>
                                                    );
                                                })}
                                                <td className="px-4 py-3 text-center text-sm font-bold text-gray-900 bg-blue-50">
                                                    {totalForRow(task.id).toFixed(1)}
                                                </td>
                                            </tr>
                                        ))}
                                        <tr className="bg-gray-50 font-bold">
                                            <td className="px-4 py-3 text-sm text-gray-900">Daily Total</td>
                                            {weekDates.map((date, i) => (
                                                <td key={i} className="px-2 py-3 text-center text-sm text-gray-900 bg-yellow-50">
                                                    {totalForDay(date).toFixed(1)}
                                                </td>
                                            ))}
                                            <td className="px-4 py-3 text-center text-sm font-bold bg-green-100">
                                                {tasks.reduce((sum, t) => sum + totalForRow(t.id), 0).toFixed(1)}
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>

                            <div className="px-4 py-4 sm:px-6 border-t border-gray-200 bg-gray-50">
                                <button
                                    onClick={saveTimesheet}
                                    disabled={saving}
                                    className="inline-flex items-center px-6 py-2 border border-transparent text-base font-medium rounded-md shadow-sm text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50"
                                >
                                    {saving ? 'Saving...' : 'Save Timesheet'}
                                </button>
                            </div>
                        </div>

                        <div className="bg-white shadow overflow-hidden sm:rounded-lg">
                            <div className="px-4 py-5 sm:px-6 border-b border-gray-200">
                                <h3 className="text-lg leading-6 font-medium text-gray-900">My Attendance History</h3>
                            </div>
                            <ul className="divide-y divide-gray-200">
                                {attendanceRecords.map(record => (
                                    <li key={record.id} className="px-4 py-4 sm:px-6 hover:bg-gray-50">
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center">
                                                <Calendar className="h-5 w-5 text-gray-400 mr-3" />
                                                <p className="text-sm font-medium text-indigo-600 truncate">{record.date}</p>
                                            </div>
                                            <div className="ml-2 flex-shrink-0 flex">
                                                <p className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${record.checkOut ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'
                                                    }`}>
                                                    {record.checkOut ? 'Completed' : 'Ongoing'}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="mt-2 sm:flex sm:justify-between">
                                            <div className="sm:flex">
                                                <p className="flex items-center text-sm text-gray-500">
                                                    In: {formatTime(record.checkIn)}
                                                </p>
                                                <p className="mt-2 flex items-center text-sm text-gray-500 sm:mt-0 sm:ml-6">
                                                    Out: {formatTime(record.checkOut)}
                                                </p>
                                            </div>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </>
                )}

                {/* Admin Section */}
                {userRole === 'admin' && (
                    <div className="bg-white shadow overflow-hidden sm:rounded-lg">
                        <div className="px-4 py-5 sm:px-6 border-b border-gray-200">
                            <h3 className="text-lg leading-6 font-medium text-gray-900">All Attendance Records</h3>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="min-w-full divide-y divide-gray-200">
                                <thead className="bg-gray-50">
                                    <tr>
                                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Employee</th>
                                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Check In</th>
                                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Check Out</th>
                                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="bg-white divide-y divide-gray-200">
                                    {allAttendance.map(record => (
                                        <tr key={record.id}>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{record.date}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{record.email || record.uid}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{formatTime(record.checkIn)}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{formatTime(record.checkOut)}</td>
                                            <td className="px-6 py-4 whitespace-nowrap">
                                                <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${record.checkOut ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'
                                                    }`}>
                                                    {record.checkOut ? 'Completed' : 'Present'}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                    {allAttendance.length === 0 && (
                                        <tr>
                                            <td colSpan="5" className="px-6 py-4 text-center text-gray-500">No attendance records found.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default Attendance;
