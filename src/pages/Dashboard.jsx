import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { format } from 'date-fns';
import { Link } from 'react-router-dom';
import { Clock, Calendar, Users, FileText, CheckCircle, AlertCircle } from 'lucide-react';

const Dashboard = () => {
    const { currentUser, userRole } = useAuth();
    const [stats, setStats] = useState({
        attendanceToday: 0, // Admin
        pendingLeaves: 0,   // Admin
        myAttendanceStatus: null, // Employee
        myUpcomingLeaves: 0 // Employee
    });
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchStats = async () => {
            if (!currentUser) return;

            try {
                const todayStr = format(new Date(), 'yyyy-MM-dd');

                if (userRole === 'admin') {
                    // Admin Stats
                    // 1. Attendance Today
                    const attendanceQ = query(collection(db, 'attendance'), where('date', '==', todayStr));
                    const attTypeSnap = await getDocs(attendanceQ);
                    const presentCount = attTypeSnap.size;

                    // 2. Pending Leaves
                    const leaveQ = query(collection(db, 'leave_requests'), where('status', '==', 'pending'));
                    const leaveSnap = await getDocs(leaveQ);
                    const pendingCount = leaveSnap.size;

                    setStats({ attendanceToday: presentCount, pendingLeaves: pendingCount });

                } else {
                    // Employee Stats
                    // 1. My Attendance Today
                    const myAttQ = query(
                        collection(db, 'attendance'),
                        where('uid', '==', currentUser.uid),
                        where('date', '==', todayStr)
                    );
                    const myAttSnap = await getDocs(myAttQ);
                    let status = 'Not Checked In';
                    if (!myAttSnap.empty) {
                        const data = myAttSnap.docs[0].data();
                        status = data.checkOut ? 'Completed' : 'Checked In';
                    }

                    // 2. Upcoming/Pending Leaves
                    const myLeaveQ = query(
                        collection(db, 'leave_requests'),
                        where('uid', '==', currentUser.uid),
                        where('status', 'in', ['pending', 'approved']),
                        where('startDate', '>=', todayStr)
                    );
                    const myLeaveSnap = await getDocs(myLeaveQ);

                    setStats({ myAttendanceStatus: status, myUpcomingLeaves: myLeaveSnap.size });
                }
            } catch (error) {
                console.error("Error fetching dashboard stats:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchStats();
    }, [currentUser, userRole]);

    return (
        <div className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8">
            <div className="md:flex md:items-center md:justify-between mb-8">
                <div className="flex-1 min-w-0">
                    <h2 className="text-2xl font-bold leading-7 text-gray-900 sm:text-3xl sm:truncate">
                        Dashboard
                    </h2>
                    <p className="mt-1 text-sm text-gray-500">
                        Welcome back, {currentUser?.email}
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {/* Admin Widgets */}
                {userRole === 'admin' && (
                    <>
                        <div className="bg-white overflow-hidden shadow rounded-lg">
                            <div className="p-5">
                                <div className="flex items-center">
                                    <div className="flex-shrink-0">
                                        <Users className="h-6 w-6 text-gray-400" />
                                    </div>
                                    <div className="ml-5 w-0 flex-1">
                                        <dl>
                                            <dt className="text-sm font-medium text-gray-500 truncate">Total Present Today</dt>
                                            <dd>
                                                <div className="text-lg font-medium text-gray-900">{loading ? '...' : stats.attendanceToday}</div>
                                            </dd>
                                        </dl>
                                    </div>
                                </div>
                            </div>
                            <div className="bg-gray-50 px-5 py-3">
                                <div className="text-sm">
                                    <Link to="/attendance" className="font-medium text-indigo-600 hover:text-indigo-500">View all</Link>
                                </div>
                            </div>
                        </div>

                        <div className="bg-white overflow-hidden shadow rounded-lg">
                            <div className="p-5">
                                <div className="flex items-center">
                                    <div className="flex-shrink-0">
                                        <AlertCircle className="h-6 w-6 text-gray-400" />
                                    </div>
                                    <div className="ml-5 w-0 flex-1">
                                        <dl>
                                            <dt className="text-sm font-medium text-gray-500 truncate">Pending Leave Requests</dt>
                                            <dd>
                                                <div className="text-lg font-medium text-gray-900">{loading ? '...' : stats.pendingLeaves}</div>
                                            </dd>
                                        </dl>
                                    </div>
                                </div>
                            </div>
                            <div className="bg-gray-50 px-5 py-3">
                                <div className="text-sm">
                                    <Link to="/leave" className="font-medium text-indigo-600 hover:text-indigo-500">Manage requests</Link>
                                </div>
                            </div>
                        </div>

                        <div className="bg-white overflow-hidden shadow rounded-lg">
                            <div className="p-5">
                                <div className="flex items-center">
                                    <div className="flex-shrink-0">
                                        <FileText className="h-6 w-6 text-gray-400" />
                                    </div>
                                    <div className="ml-5 w-0 flex-1">
                                        <dl>
                                            <dt className="text-sm font-medium text-gray-500 truncate">Reports</dt>
                                            <dd>
                                                <div className="text-lg font-medium text-gray-900">Generate</div>
                                            </dd>
                                        </dl>
                                    </div>
                                </div>
                            </div>
                            <div className="bg-gray-50 px-5 py-3">
                                <div className="text-sm">
                                    <Link to="/reports" className="font-medium text-indigo-600 hover:text-indigo-500">Go to reports</Link>
                                </div>
                            </div>
                        </div>
                    </>
                )}

                {/* Employee Widgets */}
                {userRole !== 'admin' && (
                    <>
                        <div className="bg-white overflow-hidden shadow rounded-lg">
                            <div className="p-5">
                                <div className="flex items-center">
                                    <div className="flex-shrink-0">
                                        <Clock className="h-6 w-6 text-gray-400" />
                                    </div>
                                    <div className="ml-5 w-0 flex-1">
                                        <dl>
                                            <dt className="text-sm font-medium text-gray-500 truncate">Today's Status</dt>
                                            <dd>
                                                <div className="text-lg font-medium text-gray-900">{loading ? '...' : stats.myAttendanceStatus}</div>
                                            </dd>
                                        </dl>
                                    </div>
                                </div>
                            </div>
                            <div className="bg-gray-50 px-5 py-3">
                                <div className="text-sm">
                                    <Link to="/attendance" className="font-medium text-indigo-600 hover:text-indigo-500">Check In/Out</Link>
                                </div>
                            </div>
                        </div>

                        <div className="bg-white overflow-hidden shadow rounded-lg">
                            <div className="p-5">
                                <div className="flex items-center">
                                    <div className="flex-shrink-0">
                                        <Calendar className="h-6 w-6 text-gray-400" />
                                    </div>
                                    <div className="ml-5 w-0 flex-1">
                                        <dl>
                                            <dt className="text-sm font-medium text-gray-500 truncate">Upcoming Leaves</dt>
                                            <dd>
                                                <div className="text-lg font-medium text-gray-900">{loading ? '...' : stats.myUpcomingLeaves}</div>
                                            </dd>
                                        </dl>
                                    </div>
                                </div>
                            </div>
                            <div className="bg-gray-50 px-5 py-3">
                                <div className="text-sm">
                                    <Link to="/leave" className="font-medium text-indigo-600 hover:text-indigo-500">View details</Link>
                                </div>
                            </div>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default Dashboard;
