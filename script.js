<!-- Load Firebase SDKs and Application Logic -->
    <!-- 
    * -----------------------------------------------------------------------
    * SECTION FOR EXTERNAL JAVASCRIPT FILE (e.g., app.js) - START
    * -----------------------------------------------------------------------
    * Copy all code *between* the import lines and the final END comment block
    * into your app.js file. 
    * When separating, you must ensure the Firebase imports below are also 
    * included at the top of your external app.js file.
    -->
    <script type="module">
        import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
        import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
        import { getFirestore, doc, setDoc, deleteDoc, onSnapshot, collection, query, where, Timestamp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

        // --- Global Constants ---
        const RSVP_STATUSES = ['yes', 'no', 'maybe', 'pending'];
        const ICON_MAP = {
            yes: '👍',
            no: '👎',
            maybe: '🤔',
            pending: '✉️',
            edit: '<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"><path d="M17.414 2.586a2 2 0 00-2.828 0L7 10.172V13h2.828l7.586-7.586a2 2 0 000-2.828z" /><path fill-rule="evenodd" d="M2 6a2 2 0 012-2h4a1 1 0 010 2H4v10h10v-4a1 1 0 112 0v4a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" clip-rule="evenodd" /></svg>',
            delete: '<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clip-rule="evenodd" /></svg>',
        };
        const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

        // --- Global App State ---
        const appState = {
            db: null,
            auth: null,
            userId: null,
            isAuthReady: false,
            allUserEvents: [],
            currentSelectedDate: new Date(),
            calendarDisplayMonth: new Date(),
            eventToEdit: null,
        };

        // Global Variables Access (Provided by the Canvas environment)
        const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
        const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : null;
        const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;


        // --- Utility Functions ---

        // Converts JS Date object to YYYY-MM-DD string
        const dateToInputString = (date) => {
            if (!date) return '';
            const d = new Date(date);
            const year = d.getFullYear();
            const month = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return `${year}-${month}-${day}`;
        };

        // Formats Date/Timestamp for display (e.g., Oct 25, 2025)
        const formatDisplayDate = (date) => {
            const d = date instanceof Timestamp ? date.toDate() : new Date(date);
            return d.toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
            });
        };

        // Formats Date/Timestamp to time string (e.g., 2:30 PM)
        const formatDisplayTime = (date) => {
            const d = date instanceof Timestamp ? date.toDate() : new Date(date);
            return d.toLocaleTimeString('en-US', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: true,
            });
        };

        // Creates the Firestore collection path for the current user's events
        const getEventsCollectionRef = () => {
            if (!appState.db || !appState.userId) return null;
            return collection(appState.db, 'artifacts', appId, 'users', appState.userId, 'events');
        };


        // --- Firebase Initialization and Auth ---

        const initFirebase = () => {
            if (!firebaseConfig) return;

            try {
                const app = initializeApp(firebaseConfig);
                appState.db = getFirestore(app);
                appState.auth = getAuth(app);

                // Listener for authentication state changes (handles sign-in and state resolution)
                onAuthStateChanged(appState.auth, async (user) => {
                    
                    if (user) {
                        // User is signed in (either from a previous session or successful sign-in)
                        appState.userId = user.uid;
                    } else if (initialAuthToken) {
                        // Attempt custom token sign-in if a token is available
                        try {
                            const cred = await signInWithCustomToken(appState.auth, initialAuthToken);
                            appState.userId = cred.user.uid;
                        } catch (e) {
                            console.warn("Custom token sign-in failed. Falling back to anonymous sign-in.", e);
                            const anonUser = await signInAnonymously(appState.auth);
                            appState.userId = anonUser.user.uid;
                        }
                    } else {
                        // No token, sign in anonymously to satisfy security rules
                        const anonUser = await signInAnonymously(appState.auth);
                        appState.userId = anonUser.user.uid;
                    }

                    // Only proceed with listener and rendering after the userId is guaranteed to be set
                    appState.isAuthReady = true;
                    document.getElementById('user-id-display').textContent = appState.userId;
                    
                    setupRealTimeListener();
                    renderAll();
                });

            } catch (e) {
                console.error("Firebase Initialization Error:", e);
            }
        };

        // --- Real-time Data Listener ---

        const setupRealTimeListener = () => {
            const eventsRef = getEventsCollectionRef();
            // This explicit check for userId is now less critical but still safe
            if (!eventsRef || !appState.userId) return; 

            // Setup real-time listener using onSnapshot
            onSnapshot(query(eventsRef), (snapshot) => {
                appState.allUserEvents = snapshot.docs.map(doc => ({
                    ...doc.data(),
                    event_id: doc.id,
                }));
                // Re-render components that rely on event data
                renderCalendar();
                renderDailyEvents();
                renderSummaryDirectory();
            }, (error) => {
                console.error("Firestore real-time read error:", error);
            });
        };


        // --- CRUD Operations ---

        // Handles saving a new event or updating an existing one
        const handleSaveEvent = async (eventData) => {
            const eventsRef = getEventsCollectionRef();
            if (!eventsRef) return;

            try {
                const eventDocRef = doc(eventsRef, eventData.event_id);
                await setDoc(eventDocRef, eventData);
                console.log("Event saved successfully");
            } catch (e) {
                console.error("Error saving document: ", e);
            }
        };

        // Handles deleting an event
        const handleDeleteEvent = async (eventId, eventName) => {
            const eventsRef = getEventsCollectionRef();
            if (!eventsRef) return;

            try {
                await deleteDoc(doc(eventsRef, eventId));
                console.log("Event deleted successfully:", eventName);
            } catch (e) {
                console.error("Error deleting document: ", e);
            }
        };

        // Handles RSVP status change for the current user
        const handleRsvpChange = async (event, newStatus) => {
            if (!event || !appState.userId || !appState.db) return;

            // Find the current user in the attendees list and update their status
            const updatedAttendees = event.attendees.map(attendee =>
                attendee.userId === appState.userId ? { ...attendee, rsvp_status: newStatus } : attendee
            );

            const eventsRef = getEventsCollectionRef();
            if (!eventsRef) return;

            try {
                // Update only the attendees array in the existing document
                await setDoc(doc(eventsRef, event.event_id), { attendees: updatedAttendees }, { merge: true });
                console.log(`RSVP updated to: ${newStatus} for event: ${event.name}`);
            } catch (e) {
                console.error("Error updating RSVP:", e);
            }
        };

        // --- Event Form (Modal) Logic ---

        const openModal = (event = null) => {
            appState.eventToEdit = event;
            const modal = document.getElementById('event-modal');
            const form = document.getElementById('event-form');
            form.reset(); // Clear previous form data

            // Set modal title and hidden ID field
            const modalTitle = document.getElementById('modal-title');
            const eventIdField = document.getElementById('event-id-field');
            const saveBtn = document.getElementById('save-event-btn');

            if (event) {
                modalTitle.textContent = 'Edit Event';
                saveBtn.textContent = 'Save Changes';
                eventIdField.value = event.event_id;

                // Populate fields
                document.getElementById('event-name').value = event.name;
                document.getElementById('event-date').value = dateToInputString(event.start_time.toDate());
                document.getElementById('event-start-time').value = formatDisplayTime(event.start_time.toDate()).match(/(\d{2}:\d{2})/)[0];
                document.getElementById('event-end-time').value = event.end_time ? formatDisplayTime(event.end_time.toDate()).match(/(\d{2}:\d{2})/)[0] : '';
                document.getElementById('event-details').value = event.details || '';
                
                const otherAttendees = event.attendees
                    .filter(a => a.userId !== appState.userId)
                    .map(a => a.email)
                    .join(', ');
                document.getElementById('event-attendees').value = otherAttendees;
            } else {
                modalTitle.textContent = 'Add New Event';
                saveBtn.textContent = 'Create Event';
                eventIdField.value = crypto.randomUUID(); // New UUID for new event
                document.getElementById('event-date').value = dateToInputString(appState.currentSelectedDate);
                document.getElementById('event-start-time').value = '09:00';
                document.getElementById('event-end-time').value = '10:00';
            }

            modal.classList.remove('modal-hidden');
        };

        const closeModal = () => {
            appState.eventToEdit = null;
            document.getElementById('event-modal').classList.add('modal-hidden');
        };

        const setupFormSubmission = () => {
            document.getElementById('event-form').addEventListener('submit', (e) => {
                e.preventDefault();

                const eventId = document.getElementById('event-id-field').value;
                const name = document.getElementById('event-name').value;
                const dateStr = document.getElementById('event-date').value;
                const startTime = document.getElementById('event-start-time').value;
                const endTime = document.getElementById('event-end-time').value;
                const details = document.getElementById('event-details').value;
                const attendeeEmailsInput = document.getElementById('event-attendees').value;

                if (!name || !dateStr || !startTime) {
                    console.error('Event Name, Date, and Start Time are required.');
                    return;
                }

                const startDateTime = new Date(`${dateStr}T${startTime}`);
                let endDateTime = endTime ? new Date(`${dateStr}T${endTime}`) : null;

                if (endDateTime && endDateTime < startDateTime) {
                    endDateTime.setDate(endDateTime.getDate() + 1);
                }

                // Process new attendees
                const parsedNewAttendees = attendeeEmailsInput
                    .split(',')
                    .map(email => email.trim())
                    .filter(email => email.length > 0)
                    .map(email => ({
                        userId: crypto.randomUUID(),
                        email: email,
                        rsvp_status: 'pending',
                    }));

                // Get creator's existing RSVP status if editing, otherwise set to 'yes'
                const existingEvent = appState.allUserEvents.find(e => e.event_id === eventId);
                const creatorRsvpStatus = existingEvent 
                    ? existingEvent.attendees.find(a => a.userId === appState.userId)?.rsvp_status || 'pending'
                    : 'yes';

                const currentCreatorAttendee = {
                    userId: appState.userId,
                    email: 'creator@example.com',
                    rsvp_status: creatorRsvpStatus,
                };

                const finalAttendeeList = [currentCreatorAttendee, ...parsedNewAttendees];

                const eventData = {
                    name,
                    details,
                    start_time: Timestamp.fromDate(startDateTime),
                    end_time: endDateTime ? Timestamp.fromDate(endDateTime) : null,
                    date_key: dateStr,
                    creator_id: appState.userId,
                    attendees: finalAttendeeList,
                    event_id: eventId,
                };

                handleSaveEvent(eventData);
                closeModal();
            });
        };


        // --- Rendering Logic ---

        // Renders the calendar grid based on calendarDisplayMonth
        const renderCalendar = () => {
            const calendarDaysContainer = document.getElementById('calendar-days');
            const monthDisplay = document.getElementById('current-month-display');

            if (!calendarDaysContainer) return;

            const currentMonth = appState.calendarDisplayMonth;
            monthDisplay.textContent = `${MONTHS[currentMonth.getMonth()]} ${currentMonth.getFullYear()}`;

            const startOfMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
            const endOfMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0);
            const startDayIndex = startOfMonth.getDay(); 

            let daysHtml = '';
            const calendarDays = [];

            // 1. Previous month's padding days (replicated logic)
            const prevMonthEnd = new Date(startOfMonth);
            prevMonthEnd.setDate(0);
            for (let i = startDayIndex - 1; i >= 0; i--) {
                const date = new Date(prevMonthEnd);
                date.setDate(prevMonthEnd.getDate() - i);
                calendarDays.push({ date, isCurrentMonth: false, key: dateToInputString(date) });
            }

            // 2. Current month days
            for (let i = 1; i <= endOfMonth.getDate(); i++) {
                const date = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), i);
                calendarDays.push({ date, isCurrentMonth: true, key: dateToInputString(date) });
            }

            // 3. Next month's padding days
            let nextMonthDay = 1;
            for (let i = calendarDays.length; i < 42; i++) { 
                const date = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, nextMonthDay++);
                calendarDays.push({ date, isCurrentMonth: false, key: dateToInputString(date) });
            }

            // Map events to their date key for quick lookup
            const eventsByDateKey = appState.allUserEvents.reduce((map, event) => {
                const dateKey = event.date_key;
                if (!map[dateKey]) map[dateKey] = [];
                map[dateKey].push(event);
                return map;
            }, {});

            const selectedDateKey = dateToInputString(appState.currentSelectedDate);
            const todayKey = dateToInputString(new Date());

            calendarDays.forEach(({ date, isCurrentMonth, key }) => {
                const isSelected = key === selectedDateKey;
                const hasEvents = eventsByDateKey[key] && eventsByDateKey[key].length > 0;
                const isToday = key === todayKey;

                let dayClasses = `p-1 m-0.5 rounded-lg transition-colors cursor-pointer text-sm flex flex-col items-center justify-start h-14`;

                if (isSelected) {
                    dayClasses += ' bg-indigo-600 text-white shadow-md';
                } else if (isToday) {
                    dayClasses += ' border-2 border-indigo-500 font-bold';
                }

                if (!isCurrentMonth) {
                    dayClasses += ' text-gray-400 bg-gray-50';
                } else if (!isSelected) {
                    dayClasses += ' text-gray-800 hover:bg-indigo-50';
                }

                daysHtml += `
                    <div class="${dayClasses}" data-date-key="${key}">
                        <span class="font-semibold ${isSelected ? 'text-white' : (isToday ? 'text-indigo-700' : '')}">
                            ${date.getDate()}
                        </span>
                        ${hasEvents ? `<span class="w-1.5 h-1.5 rounded-full mt-1 ${isSelected ? 'bg-white' : 'bg-indigo-500'}"></span>` : ''}
                    </div>
                `;
            });

            calendarDaysContainer.innerHTML = daysHtml;
            setupCalendarEventListeners(calendarDaysContainer);
        };

        // Renders the list of events for the selected date
        const renderDailyEvents = () => {
            const eventsListContainer = document.getElementById('daily-events-list');
            const eventsHeader = document.getElementById('daily-events-header');
            
            if (!eventsListContainer) return;

            const selectedDateKey = dateToInputString(appState.currentSelectedDate);
            eventsHeader.textContent = `Events on ${formatDisplayDate(appState.currentSelectedDate)}`;

            const eventsByDateKey = appState.allUserEvents.reduce((map, event) => {
                const dateKey = event.date_key;
                if (!map[dateKey]) map[dateKey] = [];
                map[dateKey].push(event);
                return map;
            }, {});

            const selectedDailyEvents = eventsByDateKey[selectedDateKey] || [];
            
            if (!appState.isAuthReady) {
                eventsListContainer.innerHTML = '<p class="text-center text-gray-500">Connecting to database...</p>';
                return;
            }

            if (selectedDailyEvents.length === 0) {
                eventsListContainer.innerHTML = '<p class="text-center text-gray-500 mt-8">No events scheduled for this day.</p>';
                return;
            }

            let eventsHtml = selectedDailyEvents
                .sort((a, b) => a.start_time.toDate() - b.start_time.toDate())
                .map(event => {
                    const isCreator = event.creator_id === appState.userId;
                    const currentUserAttendee = event.attendees.find(a => a.userId === appState.userId);
                    const rsvpStatus = currentUserAttendee ? currentUserAttendee.rsvp_status : 'not invited';
                    const statusColor = {
                        'yes': 'bg-green-100 text-green-700 border-green-300',
                        'no': 'bg-red-100 text-red-700 border-red-300',
                        'maybe': 'bg-yellow-100 text-yellow-700 border-yellow-300',
                        'pending': 'bg-blue-100 text-blue-700 border-blue-700',
                    }[rsvpStatus] || 'bg-gray-100 text-gray-700 border-gray-300';
                    const rsvpBaseClass = statusColor.replace(/border-[a-z]+-[0-9]+/g, '');

                    // Generate attendee list HTML
                    const attendeeListHtml = event.attendees.map((attendee, index) => {
                        const attStatusClass = {
                            'yes': 'bg-green-100 text-green-700',
                            'no': 'bg-red-100 text-red-700',
                            'maybe': 'bg-yellow-100 text-yellow-700',
                            'pending': 'bg-blue-100 text-blue-700',
                        }[attendee.rsvp_status] || 'bg-gray-100 text-gray-700';

                        return `
                            <li class="text-xs px-3 py-1 rounded-full border ${attStatusClass} font-medium">
                                ${ICON_MAP[attendee.rsvp_status]} ${attendee.email}
                                ${attendee.userId === appState.userId ? ' (You)' : ''}
                            </li>
                        `;
                    }).join('');

                    // Generate RSVP buttons for current user
                    const rsvpButtonsHtml = currentUserAttendee 
                        ? `<div class="mt-4 p-3 bg-indigo-50 rounded-lg">
                            <h4 class="text-sm font-semibold text-indigo-700 mb-2">Your RSVP Status: <span class="px-2 py-0.5 rounded-full font-bold text-xs ${rsvpBaseClass}">${rsvpStatus.toUpperCase()}</span></h4>
                            <div class="flex space-x-2">
                                ${RSVP_STATUSES.filter(s => s !== 'pending').map(status => `
                                    <button 
                                        data-event-id="${event.event_id}" 
                                        data-new-status="${status}"
                                        class="rsvp-btn text-xs px-3 py-1 rounded-lg transition font-medium border ${status === rsvpStatus ? 'ring-2 ring-offset-2 ring-indigo-500' : 'hover:bg-indigo-100'}"
                                        ${status === rsvpStatus ? 'disabled' : ''}
                                    >
                                        ${ICON_MAP[status]} ${status.charAt(0).toUpperCase() + status.slice(1)}
                                    </button>
                                `).join('')}
                            </div>
                        </div>` 
                        : '';

                    // Main event card HTML
                    return `
                        <div class="p-4 border border-gray-200 rounded-xl hover:shadow-lg transition bg-white space-y-2">
                            <div class="flex justify-between items-start">
                                <h3 class="text-xl font-bold text-indigo-700">${event.name}</h3>
                                <div class="flex space-x-2">
                                    ${isCreator ? `
                                        <button data-event-id="${event.event_id}" class="edit-event-btn p-2 text-indigo-600 hover:text-indigo-800 transition rounded-full hover:bg-indigo-50" title="Edit Event">${ICON_MAP.edit}</button>
                                        <button data-event-id="${event.event_id}" data-event-name="${event.name}" class="delete-event-btn p-2 text-red-600 hover:text-red-800 transition rounded-full hover:bg-red-50" title="Delete Event">${ICON_MAP.delete}</button>
                                    ` : ''}
                                </div>
                            </div>
                            <p class="text-sm text-gray-600 font-medium">
                                ${formatDisplayTime(event.start_time)} ${event.end_time ? `– ${formatDisplayTime(event.end_time)}` : ''}
                            </p>
                            ${event.details ? `<p class="text-gray-700 text-sm">${event.details}</p>` : ''}

                            <div class="mt-3 pt-3 border-t border-gray-100">
                                <h4 class="text-sm font-semibold text-gray-800 mb-2">Attendees (${event.attendees.length})</h4>
                                <ul class="flex flex-wrap gap-2">${attendeeListHtml}</ul>
                                ${rsvpButtonsHtml}
                            </div>
                        </div>
                    `;
                }).join('');

            eventsListContainer.innerHTML = eventsHtml;
            setupEventItemEventListeners();
        };

        // Renders the summary dashboard for all future events
        const renderSummaryDirectory = () => {
            const summaryContainer = document.getElementById('summary-directory');
            if (!summaryContainer) return;

            const now = new Date();
            
            // 1. Filter out past events
            const activeEvents = appState.allUserEvents.filter(event => {
                return event.start_time && event.start_time.toDate() > now;
            });

            // 2. Calculate summary counts
            const summary = activeEvents.reduce((acc, event) => {
                event.attendees.forEach(attendee => {
                    acc.totalAttendees++;
                    const status = attendee.rsvp_status;
                    if (acc[status] !== undefined) {
                        acc[status]++;
                    }
                });
                return acc;
            }, {
                totalEvents: activeEvents.length,
                yes: 0, no: 0, maybe: 0, pending: 0, totalAttendees: 0,
            });

            let summaryHtml = `
                <h3 class="text-xl font-bold text-gray-800 mb-4 pb-2 border-b">
                    Upcoming RSVP Directory
                </h3>
            `;
            
            if (summary.totalEvents === 0) {
                summaryHtml += '<p class="text-center text-gray-500 mt-4">No future events scheduled.</p>';
            } else {
                summaryHtml += `
                    <div class="space-y-3">
                        <div class="bg-indigo-50 p-3 rounded-lg flex justify-between font-semibold">
                            <span class="text-indigo-700">Total Future Events</span>
                            <span class="text-indigo-800">${summary.totalEvents}</span>
                        </div>
                        <div class="bg-indigo-50 p-3 rounded-lg flex justify-between font-semibold">
                            <span class="text-indigo-700">Total Invitations</span>
                            <span class="text-indigo-800">${summary.totalAttendees}</span>
                        </div>

                        <div class="grid grid-cols-2 gap-3 pt-2">
                            <!-- Confirmed -->
                            <div class="p-3 rounded-lg bg-green-100 flex flex-col items-center">
                                <div class="text-3xl">${ICON_MAP.yes}</div>
                                <div class="text-2xl font-bold text-green-800">${summary.yes}</div>
                                <div class="text-xs text-green-700">Confirmed</div>
                            </div>

                            <!-- Declined -->
                            <div class="p-3 rounded-lg bg-red-100 flex flex-col items-center">
                                <div class="text-3xl">${ICON_MAP.no}</div>
                                <div class="text-2xl font-bold text-red-800">${summary.no}</div>
                                <div class="text-xs text-red-700">Declined</div>
                            </div>

                            <!-- Maybe -->
                            <div class="p-3 rounded-lg bg-yellow-100 flex flex-col items-center">
                                <div class="text-3xl">${ICON_MAP.maybe}</div>
                                <div class="text-2xl font-bold text-yellow-800">${summary.maybe}</div>
                                <div class="text-xs text-yellow-700">Maybe</div>
                            </div>

                            <!-- Pending -->
                            <div class="p-3 rounded-lg bg-blue-100 flex flex-col items-center">
                                <div class="text-3xl">${ICON_MAP.pending}</div>
                                <div class="text-2xl font-bold text-blue-800">${summary.pending}</div>
                                <div class="text-xs text-blue-700">Pending</div>
                            </div>
                        </div>
                    </div>
                `;
            }

            summaryContainer.innerHTML = summaryHtml;
        };
        
        // Renders all major components
        const renderAll = () => {
            if (!appState.userId) return; // Safety check
            renderCalendar();
            renderDailyEvents();
            renderSummaryDirectory();
        };


        // --- Event Listener Setup ---

        // Setup listeners for calendar day clicks and navigation buttons
        const setupCalendarEventListeners = (container) => {
            // Remove previous listeners (important for dynamic content)
            const newContainer = container.cloneNode(true);
            container.parentNode.replaceChild(newContainer, container);

            newContainer.querySelectorAll('[data-date-key]').forEach(dayElement => {
                dayElement.addEventListener('click', (e) => {
                    const dateKey = e.currentTarget.getAttribute('data-date-key');
                    const [year, month, day] = dateKey.split('-').map(Number);
                    
                    appState.currentSelectedDate = new Date(year, month - 1, day);
                    renderCalendar(); // Re-render to highlight selected day
                    renderDailyEvents(); // Show events for the new date
                });
            });

            document.getElementById('prev-month-btn').onclick = () => {
                appState.calendarDisplayMonth.setMonth(appState.calendarDisplayMonth.getMonth() - 1);
                renderCalendar();
            };
            document.getElementById('next-month-btn').onclick = () => {
                appState.calendarDisplayMonth.setMonth(appState.calendarDisplayMonth.getMonth() + 1);
                renderCalendar();
            };
        };

        // Setup listeners for event items (edit, delete, RSVP)
        const setupEventItemEventListeners = () => {
            // Edit button handler
            document.querySelectorAll('.edit-event-btn').forEach(button => {
                button.onclick = (e) => {
                    const eventId = e.currentTarget.getAttribute('data-event-id');
                    const event = appState.allUserEvents.find(e => e.event_id === eventId);
                    if (event) openModal(event);
                };
            });

            // Delete button handler
            document.querySelectorAll('.delete-event-btn').forEach(button => {
                button.onclick = (e) => {
                    const eventId = e.currentTarget.getAttribute('data-event-id');
                    const eventName = e.currentTarget.getAttribute('data-event-name');
                    // Direct deletion (no confirm dialog as per instructions)
                    handleDeleteEvent(eventId, eventName);
                };
            });

            // RSVP button handler
            document.querySelectorAll('.rsvp-btn').forEach(button => {
                button.onclick = (e) => {
                    const eventId = e.currentTarget.getAttribute('data-event-id');
                    const newStatus = e.currentTarget.getAttribute('data-new-status');
                    const event = appState.allUserEvents.find(e => e.event_id === eventId);
                    if (event) handleRsvpChange(event, newStatus);
                };
            });
        };

        // Setup listeners for global UI elements (Add button, Modal Close)
        const setupGlobalUIEventListeners = () => {
            document.getElementById('add-event-btn').onclick = () => openModal(null);
            document.getElementById('cancel-modal-btn').onclick = closeModal;
            
            // Close modal when clicking outside (on the overlay)
            document.getElementById('event-modal').addEventListener('click', (e) => {
                if (e.target.id === 'event-modal') {
                    closeModal();
                }
            });
        };


        // --- Application Entry Point ---

        window.onload = function() {
            // 1. Initialize Firebase
            initFirebase();

            // 2. Setup static listeners (modal open/close, form submission)
            setupGlobalUIEventListeners();
            setupFormSubmission();
            
            // Initial render called inside initFirebase after authentication is complete
        };

        // -----------------------------------------------------------------------
        // SECTION FOR EXTERNAL JAVASCRIPT FILE (e.g., app.js) - END
        // -----------------------------------------------------------------------
        //
    </script>