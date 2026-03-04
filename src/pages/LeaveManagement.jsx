import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import { collection, addDoc, query, where, getDocs, deleteDoc, doc, updateDoc, serverTimestamp, orderBy, getDoc } from 'firebase/firestore';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { Calendar, Plus, Trash2, CheckCircle, Clock, XCircle } from 'lucide-react';

const LeaveManagement = () => {
    const { currentUser, userRole } = useAuth();
    const [leaves, setLeaves] = useState([]);
    const [loading, setLoading] = useState(true);
    // Employee management (admin)
    const [employees, setEmployees] = useState([]);
    const [empName, setEmpName] = useState('');
    const [empEmail, setEmpEmail] = useState('');
    const [empService, setEmpService] = useState('');
    const [empRole, setEmpRole] = useState('employee');
    const [creatingEmployee, setCreatingEmployee] = useState(false);
    const [showForm, setShowForm] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [activeTab, setActiveTab] = useState('all'); // all, pending, approved, rejected
    const [adminViewAll, setAdminViewAll] = useState(false);
    // role assignment form state
    const [roleEmail, setRoleEmail] = useState('');
    const [roleValue, setRoleValue] = useState('employee');
    const [assigningRole, setAssigningRole] = useState(false);

    const [formData, setFormData] = useState({
        leaveType: 'sick',
        startDate: '',
        endDate: '',
        reason: ''
    });

    const leaveTypes = ['sick', 'casual', 'maternity', 'unpaid', 'other'];

    const fetchLeaves = async () => {
        if (!currentUser) return;
        setLoading(true);
        try {
            let q;
            if (userRole === 'admin' && adminViewAll) {
                // Admin viewing all leaves
                q = query(
                    collection(db, 'leave_requests'),
                    orderBy('createdAt', 'desc')
                );
            } else {
                // Employee viewing their own leaves
                q = query(
                    collection(db, 'leave_requests'),
                    where('uid', '==', currentUser.uid),
                    orderBy('createdAt', 'desc')
                );
            }
            const snapshot = await getDocs(q);
            const leaveRecords = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            setLeaves(leaveRecords);
            // if admin, also load employee directory once
            if (userRole === 'admin') {
                try {
                    const empQ = query(collection(db, 'employees'), orderBy('createdAt', 'desc'));
                    const empSnap = await getDocs(empQ);
                    setEmployees(empSnap.docs.map(d => ({ id: d.id, ...d.data() })));
                } catch (err) {
                    console.warn('Failed to load employees:', err);
                }
            }
        } catch (error) {
            console.error('Error fetching leaves:', error);
            toast.error('Failed to load leave requests');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchLeaves();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentUser, userRole, adminViewAll]); // fetchLeaves is stable enough here

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: value
        }));
    };

    const handleSubmitLeave = async (e) => {
        e.preventDefault();

        if (!formData.startDate || !formData.endDate || !formData.reason.trim()) {
            toast.error('Please fill in all fields');
            return;
        }

        if (new Date(formData.startDate) > new Date(formData.endDate)) {
            toast.error('Start date cannot be after end date');
            return;
        }

        setSubmitting(true);
        try {
            // attempt to attach employee metadata if profile exists
            let employeeProfile = null;
            try {
                const empQ = query(collection(db, 'employees'), where('email', '==', currentUser.email));
                const empSnap = await getDocs(empQ);
                if (!empSnap.empty) employeeProfile = empSnap.docs[0].data();
            } catch (err) {
                console.warn('Employee lookup failed:', err);
            }
            const payload = {
                uid: currentUser.uid,
                email: currentUser.email,
                leaveType: formData.leaveType,
                startDate: formData.startDate,
                endDate: formData.endDate,
                reason: formData.reason,
                status: 'pending',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            };
            if (employeeProfile) {
                payload.employeeId = employeeProfile.employeeId;
                payload.employeeName = employeeProfile.name;
                payload.service = employeeProfile.service;
            }
            const docRef = await addDoc(collection(db, 'leave_requests'), payload);

            try {
                const snap = await getDoc(docRef);
                console.log('Leave created:', docRef.id, snap.exists() ? snap.data() : null);
            } catch (readErr) {
                console.warn('Created doc but failed to read it immediately:', readErr);
            }

            toast.success('Leave request submitted successfully!');
            setFormData({ leaveType: 'sick', startDate: '', endDate: '', reason: '' });
            setShowForm(false);
            fetchLeaves();
        } catch (error) {
            console.error('Error submitting leave:', error);
            toast.error(`Failed to submit leave request: ${error.message}`);
        } finally {
            setSubmitting(false);
        }
    };

    // Admin utilities: employee profiles
    const generateEmployeeId = () => {
        const now = Date.now().toString().slice(-6);
        return `EMP-${now}`;
    };

    const handleCreateEmployee = async (e) => {
        e.preventDefault();
        if (!empName.trim() || !empEmail.trim()) {
            toast.error('Name and email are required');
            return;
        }
        setCreatingEmployee(true);
        try {
            const empId = generateEmployeeId();
            await addDoc(collection(db, 'employees'), {
                employeeId: empId,
                name: empName,
                email: empEmail,
                service: empService,
                role: empRole,
                createdAt: serverTimestamp()
            });
            toast.success('Employee profile created: ' + empId);
            setEmpName(''); setEmpEmail(''); setEmpService(''); setEmpRole('employee');
            fetchLeaves();
        } catch (err) {
            console.error('Failed to create employee:', err);
            toast.error('Failed to create employee');
        } finally {
            setCreatingEmployee(false);
        }
    };

    const handleAssignRole = async (e) => {
        e.preventDefault();
        if (!roleEmail.trim()) {
            toast.error('Email required');
            return;
        }
        setAssigningRole(true);
        try {
            // need users collection doc with uid; we can query by email
            const userQuery = query(collection(db, 'users'), where('email', '==', roleEmail));
            const snap = await getDocs(userQuery);
            if (snap.empty) {
                toast.error('No user with that email');
            } else {
                const userDoc = snap.docs[0];
                await updateDoc(userDoc.ref, { role: roleValue });
                toast.success('Role updated');
            }
        } catch (err) {
            console.error('Assign role failed', err);
            toast.error('Could not assign role');
        } finally {
            setAssigningRole(false);
        }
    };

    const handleDeleteLeave = async (leaveId) => {
        if (!window.confirm('Are you sure you want to delete this leave request?')) return;

        try {
            await deleteDoc(doc(db, 'leave_requests', leaveId));
            toast.success('Leave request deleted');
            fetchLeaves();
        } catch (error) {
            console.error('Error deleting leave:', error);
            toast.error('Failed to delete leave request');
        }
    };

    const handleApproveLeave = async (leaveId) => {
        try {
            await updateDoc(doc(db, 'leave_requests', leaveId), {
                status: 'approved',
                updatedAt: serverTimestamp()
            });
            toast.success('Leave approved');
            fetchLeaves();
        } catch (error) {
            console.error('Error approving leave:', error);
            toast.error('Failed to approve leave');
        }
    };

    const handleRejectLeave = async (leaveId) => {
        try {
            await updateDoc(doc(db, 'leave_requests', leaveId), {
                status: 'rejected',
                updatedAt: serverTimestamp()
            });
            toast.success('Leave rejected');
            fetchLeaves();
        } catch (error) {
            console.error('Error rejecting leave:', error);
            toast.error('Failed to reject leave');
        }
    };

    const getFilteredLeaves = () => {
        if (activeTab === 'all') return leaves;
        return leaves.filter(leave => leave.status === activeTab);
    };

    const getStatusBadge = (status) => {
        const badges = {
            pending: { bg: 'bg-yellow-100', text: 'text-yellow-800', icon: Clock },
            approved: { bg: 'bg-green-100', text: 'text-green-800', icon: CheckCircle },
            rejected: { bg: 'bg-red-100', text: 'text-red-800', icon: XCircle }
        };
        const badge = badges[status] || badges.pending;
        const Icon = badge.icon;
        return { ...badge, Icon };
    };

    const calculateDays = (startDate, endDate) => {
        const start = new Date(startDate);
        const end = new Date(endDate);
        return Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1;
    };

    const filteredLeaves = getFilteredLeaves();
    const statCounts = {
        pending: leaves.filter(l => l.status === 'pending').length,
        approved: leaves.filter(l => l.status === 'approved').length,
        rejected: leaves.filter(l => l.status === 'rejected').length
    };

    return (
        <div className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
            <div className="px-4 py-6 sm:px-0">
                <div className="md:flex md:items-center md:justify-between mb-8">
                    <div className="flex-1 min-w-0">
                        <h2 className="text-3xl font-bold text-gray-900">Leave Management</h2>
                        <p className="mt-1 text-sm text-gray-500">
                            Manage your leave requests and track approvals
                        </p>
                    </div>
                    {userRole !== 'admin' && (
                        <div className="mt-4 md:mt-0 md:ml-4">
                            <button
                                onClick={() => setShowForm(!showForm)}
                                className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 hover:bg-indigo-700"
                            >
                                <Plus className="h-5 w-5 mr-2" />
                                Request Leave
                            </button>
                        </div>
                    )}
                </div>

                {/* Admin View Toggle */}
                {userRole === 'admin' && (
                    <>
                      <div className="mb-6 flex items-center space-x-4">
                          <label className="flex items-center">
                              <input
                                  type="checkbox"
                                  checked={adminViewAll}
                                  onChange={(e) => setAdminViewAll(e.target.checked)}
                                  className="h-4 w-4 text-indigo-600 focus:ring-indigo-500 border-gray-300 rounded"
                              />
                              <span className="ml-2 text-sm text-gray-700">View All Employee Leaves</span>
                          </label>
                      </div>

                      {/* Admin: Employee directory & create form */}
                      <div className="bg-white shadow rounded-lg mb-8 p-6">
                        <h3 className="text-lg font-medium text-gray-900 mb-4">Employee Directory</h3>
                        <div className="mb-4">
                          <form onSubmit={handleCreateEmployee} className="grid grid-cols-1 md:grid-cols-4 gap-4">
                            <input
                              type="text"
                              placeholder="Name"
                              value={empName}
                              onChange={e => setEmpName(e.target.value)}
                              className="border px-2 py-1 rounded"
                              required
                            />
                            <input
                              type="email"
                              placeholder="Email"
                              value={empEmail}
                              onChange={e => setEmpEmail(e.target.value)}
                              className="border px-2 py-1 rounded"
                              required
                            />
                            <input
                              type="text"
                              placeholder="Service/Dept"
                              value={empService}
                              onChange={e => setEmpService(e.target.value)}
                              className="border px-2 py-1 rounded"
                            />
                            <button
                              type="submit"
                              disabled={creatingEmployee}
                              className="px-4 py-2 bg-indigo-600 text-white rounded disabled:opacity-50"
                            >
                              {creatingEmployee ? 'Creating...' : 'Add Employee'}
                            </button>
                          </form>
                        </div>

                        {/* Admin role assignment */}
                        <div className="mb-4 border-t pt-4">
                          <h4 className="text-md font-medium mb-2">Assign User Role</h4>
                          <form onSubmit={handleAssignRole} className="flex space-x-2 items-center">
                            <input
                              type="email"
                              placeholder="user email"
                              value={roleEmail}
                              onChange={e => setRoleEmail(e.target.value)}
                              className="border px-2 py-1 rounded"
                              required
                            />
                            <select
                              value={roleValue}
                              onChange={e => setRoleValue(e.target.value)}
                              className="border px-2 py-1 rounded"
                            >
                              <option value="employee">Employee</option>
                              <option value="admin">Admin</option>
                            </select>
                            <button
                              type="submit"
                              disabled={assigningRole}
                              className="px-3 py-1 bg-green-600 text-white rounded disabled:opacity-50"
                            >
                              {assigningRole ? 'Saving...' : 'Set Role'}
                            </button>
                          </form>
                        </div>
                        <div className="max-h-40 overflow-y-auto">
                          {employees.length === 0 ? (
                            <p className="text-gray-500">No employees.</p>
                          ) : (
                            <ul className="divide-y divide-gray-200">
                              {employees.map(emp => (
                                <li key={emp.id} className="py-2">
                                  {emp.employeeId} - {emp.name} ({emp.email}){emp.service ? ` [${emp.service}]` : ''}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </>
                )}

                {/* New Leave Form */}
                {showForm && userRole !== 'admin' && (
                    <div className="bg-white shadow rounded-lg mb-8 p-6">
                        <h3 className="text-lg font-medium text-gray-900 mb-4">Request New Leave</h3>
                        <form onSubmit={handleSubmitLeave} className="space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Leave Type</label>
                                    <select
                                        name="leaveType"
                                        value={formData.leaveType}
                                        onChange={handleInputChange}
                                        className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-indigo-500 focus:border-indigo-500"
                                    >
                                        {leaveTypes.map(type => (
                                            <option key={type} value={type}>
                                                {type.charAt(0).toUpperCase() + type.slice(1)}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Start Date</label>
                                    <input
                                        type="date"
                                        name="startDate"
                                        value={formData.startDate}
                                        onChange={handleInputChange}
                                        className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-indigo-500 focus:border-indigo-500"
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">End Date</label>
                                    <input
                                        type="date"
                                        name="endDate"
                                        value={formData.endDate}
                                        onChange={handleInputChange}
                                        className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-indigo-500 focus:border-indigo-500"
                                    />
                                </div>

                                {formData.startDate && formData.endDate && (
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Total Days</label>
                                        <div className="w-full px-3 py-2 border border-gray-300 rounded-md bg-gray-50 text-gray-900 font-semibold">
                                            {calculateDays(formData.startDate, formData.endDate)} days
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Reason</label>
                                <textarea
                                    name="reason"
                                    value={formData.reason}
                                    onChange={handleInputChange}
                                    rows="3"
                                    placeholder="Enter reason for leave..."
                                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-indigo-500 focus:border-indigo-500"
                                />
                            </div>

                            <div className="flex space-x-3">
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50"
                                >
                                    {submitting ? 'Submitting...' : 'Submit Request'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowForm(false)}
                                    className="inline-flex items-center px-4 py-2 border border-gray-300 text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50"
                                >
                                    Cancel
                                </button>
                            </div>
                        </form>
                    </div>
                )}

                {/* Stats Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
                    <div className="bg-white rounded-lg shadow p-6">
                        <div className="flex items-center">
                            <Clock className="h-6 w-6 text-yellow-500 mr-3" />
                            <div>
                                <p className="text-gray-600 text-sm">Pending</p>
                                <p className="text-2xl font-bold text-gray-900">{statCounts.pending}</p>
                            </div>
                        </div>
                    </div>
                    <div className="bg-white rounded-lg shadow p-6">
                        <div className="flex items-center">
                            <CheckCircle className="h-6 w-6 text-green-500 mr-3" />
                            <div>
                                <p className="text-gray-600 text-sm">Approved</p>
                                <p className="text-2xl font-bold text-gray-900">{statCounts.approved}</p>
                            </div>
                        </div>
                    </div>
                    <div className="bg-white rounded-lg shadow p-6">
                        <div className="flex items-center">
                            <XCircle className="h-6 w-6 text-red-500 mr-3" />
                            <div>
                                <p className="text-gray-600 text-sm">Rejected</p>
                                <p className="text-2xl font-bold text-gray-900">{statCounts.rejected}</p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Filter Tabs */}
                <div className="mb-6 border-b border-gray-200">
                    <div className="flex space-x-8">
                        {['all', 'pending', 'approved', 'rejected'].map(tab => (
                            <button
                                key={tab}
                                onClick={() => setActiveTab(tab)}
                                className={`py-2 px-1 border-b-2 font-medium text-sm ${
                                    activeTab === tab
                                        ? 'border-indigo-500 text-indigo-600'
                                        : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                                }`}
                            >
                                {tab.charAt(0).toUpperCase() + tab.slice(1)} ({
                                    tab === 'all' ? leaves.length : statCounts[tab]
                                })
                            </button>
                        ))}
                    </div>
                </div>

                {/* Leave Requests List */}
                {loading ? (
                    <div className="text-center py-12">
                        <p className="text-gray-500">Loading leave requests...</p>
                    </div>
                ) : filteredLeaves.length === 0 ? (
                    <div className="bg-white shadow rounded-lg p-12 text-center">
                        <Calendar className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                        <p className="text-gray-500 text-lg">No {activeTab !== 'all' ? activeTab : ''} leave requests</p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {filteredLeaves.map(leave => {
                            const badge = getStatusBadge(leave.status);
                            const Icon = badge.Icon;
                            const days = calculateDays(leave.startDate, leave.endDate);
                            return (
                                <div key={leave.id} className="bg-white shadow rounded-lg p-6 hover:shadow-lg transition">
                                    <div className="flex items-start justify-between">
                                        <div className="flex-1">
                                            <div className="flex items-center space-x-3 mb-2">
                                                <h3 className="text-lg font-medium text-gray-900">
                                                    {leave.leaveType.charAt(0).toUpperCase() + leave.leaveType.slice(1)} Leave
                                                </h3>
                                                <span className={`inline-flex items-center space-x-1 px-3 py-1 rounded-full text-sm font-semibold ${badge.bg} ${badge.text}`}>
                                                    <Icon className="h-4 w-4" />
                                                    <span>{leave.status.charAt(0).toUpperCase() + leave.status.slice(1)}</span>
                                                </span>
                                                {leave.employeeId && (
                                                    <span className="text-sm text-gray-500">
                                                        ID: {leave.employeeId}
                                                    </span>
                                                )}
                                                {leave.employeeName && (
                                                    <span className="text-sm text-gray-500">
                                                        {leave.employeeName}
                                                    </span>
                                                )}
                                                {leave.service && (
                                                    <span className="text-sm text-gray-500">
                                                        [{leave.service}]
                                                    </span>
                                                )}
                                                {adminViewAll && !leave.employeeName && (
                                                    <span className="text-sm text-gray-500">
                                                        ({leave.email})
                                                    </span>
                                                )}
                                            </div>

                                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4 text-sm">
                                                <div>
                                                    <p className="text-gray-500">Start Date</p>
                                                    <p className="font-medium text-gray-900">{format(new Date(leave.startDate), 'MMM dd, yyyy')}</p>
                                                </div>
                                                <div>
                                                    <p className="text-gray-500">End Date</p>
                                                    <p className="font-medium text-gray-900">{format(new Date(leave.endDate), 'MMM dd, yyyy')}</p>
                                                </div>
                                                <div>
                                                    <p className="text-gray-500">Total Days</p>
                                                    <p className="font-medium text-gray-900">{days} day{days > 1 ? 's' : ''}</p>
                                                </div>
                                                <div>
                                                    <p className="text-gray-500">Requested</p>
                                                    <p className="font-medium text-gray-900">
                                                        {leave.createdAt ? format(leave.createdAt.toDate(), 'MMM dd, yyyy') : '--'}
                                                    </p>
                                                </div>
                                            </div>

                                            {leave.reason && (
                                                <div className="mt-3 p-3 bg-gray-50 rounded">
                                                    <p className="text-xs text-gray-600 font-semibold">Reason:</p>
                                                    <p className="text-sm text-gray-700">{leave.reason}</p>
                                                </div>
                                            )}
                                        </div>

                                        {/* Actions */}
                                        <div className="ml-4 flex flex-col space-y-2">
                                            {/* Employee: Delete pending */}
                                            {userRole !== 'admin' && leave.status === 'pending' && (
                                                <button
                                                    onClick={() => handleDeleteLeave(leave.id)}
                                                    className="inline-flex items-center px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded"
                                                >
                                                    <Trash2 className="h-4 w-4 mr-1" />
                                                    Delete
                                                </button>
                                            )}

                                            {/* Admin: Approve/Reject pending */}
                                            {userRole === 'admin' && leave.status === 'pending' && (
                                                <>
                                                    <button
                                                        onClick={() => handleApproveLeave(leave.id)}
                                                        className="inline-flex items-center px-3 py-2 text-sm text-green-600 hover:bg-green-50 rounded"
                                                    >
                                                        <CheckCircle className="h-4 w-4 mr-1" />
                                                        Approve
                                                    </button>
                                                    <button
                                                        onClick={() => handleRejectLeave(leave.id)}
                                                        className="inline-flex items-center px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded"
                                                    >
                                                        <XCircle className="h-4 w-4 mr-1" />
                                                        Reject
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
};

export default LeaveManagement;
