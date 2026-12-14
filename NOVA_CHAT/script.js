
import { auth, database } from "./firebase.js";

import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    updateProfile,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";

import {
    ref,
    set,
    get,
    push,
    onValue,
    update
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-database.js";


// =====================================
// DOM ELEMENTS
// =====================================

// Authentication

const authPage = document.getElementById("authPage");
const authForm = document.getElementById("authForm");

const formTitle = document.getElementById("formTitle");
const formDescription = document.getElementById("formDescription");

const nameGroup = document.getElementById("nameGroup");
const username = document.getElementById("username");

const email = document.getElementById("email");
const password = document.getElementById("password");

const submitBtn = document.getElementById("submitBtn");
const switchBtn = document.getElementById("switchBtn");
const switchText = document.getElementById("switchText");

const message = document.getElementById("message");


// Dashboard

const dashboardPage = document.getElementById("dashboardPage");

const createRoomBtn = document.getElementById("createRoomBtn");
const joinRoomForm = document.getElementById("joinRoomForm");

const inviteCodeInput = document.getElementById("inviteCode");

const dashboardMessage = document.getElementById("dashboardMessage");

const logoutBtn = document.getElementById("logoutBtn");


// Chat

const chatPage = document.getElementById("chatPage");

const roomTitle = document.getElementById("roomTitle");
const roomStatus = document.getElementById("roomStatus");

const messagesContainer = document.getElementById("messagesContainer");
const messagesList = document.getElementById("messagesList");

const emptyChat = document.getElementById("emptyChat");

const messageForm = document.getElementById("messageForm");
const messageInput = document.getElementById("messageInput");

const sendMessageBtn = document.getElementById("sendMessageBtn");

const chatMessage = document.getElementById("chatMessage");

const leaveRoomBtn = document.getElementById("leaveRoomBtn");
const closeRoomBtn = document.getElementById("closeRoomBtn");
const copyInviteBtn = document.getElementById("copyInviteBtn");


// =====================================
// APPLICATION STATE
// =====================================

let isRegisterMode = false;

let currentUser = null;
let currentRoomId = null;
let currentInviteCode = null;

let unsubscribeMessages = null;
let unsubscribeMembers = null;
let unsubscribeClosed = null;


// =====================================
// PAGE NAVIGATION
// =====================================

function showPage(page) {

    authPage.hidden = page !== "auth";

    dashboardPage.hidden = page !== "dashboard";

    chatPage.hidden = page !== "chat";

}


// =====================================
// AUTHENTICATION MODE
// =====================================

switchBtn.addEventListener("click", () => {

    isRegisterMode = !isRegisterMode;

    nameGroup.hidden = !isRegisterMode;

    username.required = isRegisterMode;

    username.autocomplete = "nickname";

    password.autocomplete = isRegisterMode
        ? "new-password"
        : "current-password";

    formTitle.textContent = isRegisterMode
        ? "Create Account"
        : "Welcome Back";

    formDescription.textContent = isRegisterMode
        ? "Create your NOVA CHAT account."
        : "Sign in to continue your conversations.";

    submitBtn.innerHTML = isRegisterMode
        ? 'Create Account <span>↗</span>'
        : 'Sign In <span>↗</span>';

    switchText.textContent = isRegisterMode
        ? "Already have an account?"
        : "Don't have an account?";

    switchBtn.textContent = isRegisterMode
        ? "Sign In"
        : "Create Account";

    message.textContent = "";

});


// =====================================
// REGISTER AND LOGIN
// =====================================

authForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    const userEmail = email.value.trim();

    const userPassword = password.value;

    submitBtn.disabled = true;

    message.textContent = "Please wait...";

    try {

        if (isRegisterMode) {

            const name = username.value.trim();

            if (!name) {
                throw new Error("Please enter your username.");
            }

            const result = await createUserWithEmailAndPassword(
                auth,
                userEmail,
                userPassword
            );

            await updateProfile(result.user, {
                displayName: name
            });

            await set(
                ref(database, `users/${result.user.uid}`),
                {
                    username: name,
                    email: userEmail,
                    createdAt: Date.now()
                }
            );

            message.textContent =
                "Account created successfully!";

        } else {

            await signInWithEmailAndPassword(
                auth,
                userEmail,
                userPassword
            );

            message.textContent = "Welcome back!";

        }

    } catch (error) {

        console.error("Authentication error:", error);

        const errors = {

            "auth/email-already-in-use":
                "This email is already registered.",

            "auth/invalid-email":
                "Please enter a valid email.",

            "auth/weak-password":
                "Password must be at least 6 characters.",

            "auth/invalid-credential":
                "Email or password is incorrect.",

            "auth/network-request-failed":
                "Network connection failed."

        };

        message.textContent =
            errors[error.code] ||
            error.message ||
            "Something went wrong.";

    } finally {

        submitBtn.disabled = false;

    }

});


// =====================================
// AUTH STATE LISTENER
// =====================================

onAuthStateChanged(auth, (user) => {

    currentUser = user;

    if (user) {

        showPage("dashboard");

        dashboardMessage.textContent =
            `Welcome, ${user.displayName || "User"}!`;

    } else {

        stopRoomListeners();

        currentRoomId = null;

        currentInviteCode = null;

        showPage("auth");

    }

});


// =====================================
// INVITATION CODE GENERATOR
// =====================================

function generateInviteCode() {

    const characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    const randomValues = new Uint8Array(10);

    crypto.getRandomValues(randomValues);

    return Array.from(randomValues)
        .map(value => {
            const maxValid = 256 - (256 % characters.length);

            while (value >= maxValid) {
                const randomByte = new Uint8Array(1);
                crypto.getRandomValues(randomByte);
                value = randomByte[0];
            }

            return characters[value % characters.length];
        })
        .join("");

}



// =====================================
// CREATE PRIVATE ROOM
// =====================================

createRoomBtn.addEventListener("click", async () => {

    if (!currentUser) return;

    createRoomBtn.disabled = true;

    dashboardMessage.textContent =
        "Creating your private room...";

    try {

        const roomRef = push(ref(database, "rooms"));

        const roomId = roomRef.key;

        const code = generateInviteCode();

        

        // Create room information

        await set(
            ref(database, `rooms/${roomId}/info`),
            {
                createdBy: currentUser.uid,
                createdAt: Date.now()
            }
        );

        // Register room owner

        await set(
            ref(
                database,
                `rooms/${roomId}/members/${currentUser.uid}`
            ),
            {
                uid: currentUser.uid,
                role: "owner",
                joinedAt: Date.now()
            }
        );

        // Create invitation

        await set(
            ref(database, `invites/${code}`),
            {
                roomId: roomId,
                createdBy: currentUser.uid,
                createdAt: Date.now(),
                expiresAt: Date.now() + 24 * 60 * 60 * 1000
            }
        );

        currentInviteCode = code;

        dashboardMessage.textContent =
            `Room created! Invitation code: ${code}`;

        openRoom(roomId, code);

    } catch (error) {

        console.error("Room creation error:", error);

        dashboardMessage.textContent =
            error.message || "Could not create the room.";

    } finally {

        createRoomBtn.disabled = false;

    }

});


// =====================================
// JOIN PRIVATE ROOM
// =====================================

joinRoomForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    if (!currentUser) return;

    const code = inviteCodeInput.value
        .trim()
        .toUpperCase();

    if (!code) return;

    const joinButton = joinRoomForm.querySelector(
        'button[type="submit"]'
    );

    if (joinButton) {
        joinButton.disabled = true;
    }

    dashboardMessage.textContent =
        "Checking invitation code...";

    try {

        // Find invitation

        const inviteSnapshot = await get(
            ref(database, `invites/${code}`)
        );

        if (!inviteSnapshot.exists()) {

            throw new Error("Invalid invitation code.");

        }

        const invitation = inviteSnapshot.val();

        // Validate invitation data

        if (
            !invitation ||
            typeof invitation.roomId !== "string" ||
            typeof invitation.createdBy !== "string" ||
            typeof invitation.expiresAt !== "number"
        ) {

            throw new Error("Invalid invitation data.");

        }

        // Check expiration

        if (invitation.expiresAt <= Date.now()) {

            throw new Error("This invitation has expired.");

        }

        // Prevent owner from joining again

        if (invitation.createdBy === currentUser.uid) {

            throw new Error(
                "You are already the room owner."
            );

        }

        // Guest membership

        const guestRef = ref(
            database,
            `rooms/${invitation.roomId}/members/${currentUser.uid}`
        );

        await set(guestRef, {

            uid: currentUser.uid,

            role: "guest",

            joinedAt: Date.now(),

            inviteCode: code

        });

        // Verify membership

        const verifySnapshot = await get(guestRef);

        const guest = verifySnapshot.val();

        if (
            !guest ||
            guest.uid !== currentUser.uid ||
            guest.role !== "guest"
        ) {

            throw new Error(
                "You could not join this room."
            );

        }

        currentInviteCode = code;

        dashboardMessage.textContent =
            "Connected successfully!";

        openRoom(invitation.roomId, code);

  
} catch (error) {

    console.error("Join room error:", error);

    if (
        error.code === "PERMISSION_DENIED" ||
        error.message?.includes("PERMISSION_DENIED")
    ) {

        dashboardMessage.textContent =
            "This invitation is invalid, expired, or the room has been closed.";

    } else {

        dashboardMessage.textContent =
            error.message || "Could not join this room.";

    }

} finally {


        if (joinButton) {
            joinButton.disabled = false;
        }

    }

});


// =====================================
// OPEN CHAT ROOM
// =====================================

function openRoom(roomId, code) {

    stopRoomListeners();

    currentRoomId = roomId;

    currentInviteCode = code;

    showPage("chat");

closeRoomBtn.hidden = true;
const roomInfoRef = ref(
    database,
    `rooms/${roomId}/info`
);


get(roomInfoRef)
    .then((snapshot) => {

        // Ignore results from an old room
        if (currentRoomId !== roomId) return;

        if (!snapshot.exists()) {
            closeRoomBtn.hidden = true;
            return;
        }

        const roomInfo = snapshot.val();

        const isOwner =
            roomInfo.createdBy === currentUser.uid;

        closeRoomBtn.hidden = !isOwner;

    })
    .catch((error) => {

        console.error("Room info error:", error);

        // Ignore errors from an old room
        if (currentRoomId !== roomId) return;

        closeRoomBtn.hidden = true;

    });

    roomTitle.textContent =
        "Your Private Group Chat";

    roomStatus.textContent =
        `Invitation code: ${code}`;

    messagesList.innerHTML = "";

    emptyChat.hidden = false;

    chatMessage.textContent = "";


    // =================================
    // LISTEN TO ROOM MEMBERS
    // =================================

    const membersRef = ref(
        database,
        `rooms/${roomId}/members`
    );

    unsubscribeMembers = onValue(
        membersRef,

        (snapshot) => {

            const members = snapshot.val() || {};

            const count = Object.values(members).filter(
                member =>
                    member &&
                    (
                        member.role === "owner" ||
                        member.role === "guest"
                    )
            ).length;

            roomStatus.textContent =
                `${count} members · Code: ${code}`;

        },

        (error) => {

            console.error("Members listener:", error);

            chatMessage.textContent =
                "Could not load room members.";

        }
    );


    // =================================
    // LISTEN TO MESSAGES
    // =================================

    const messagesRef = ref(
        database,
        `rooms/${roomId}/messages`
    );

    unsubscribeMessages = onValue(
        messagesRef,

        (snapshot) => {

            const messages = snapshot.val() || {};

            renderMessages(messages);

        },

        (error) => {

            console.error("Messages listener:", error);

            chatMessage.textContent =
                "Could not load messages.";

        }
    );


    // =================================
    // LISTEN TO ROOM STATUS
    // =================================

    const roomRef = ref(
        database,
        `rooms/${roomId}/closed`
    );

    unsubscribeClosed = onValue(
        roomRef,

        (snapshot) => {

            const isClosed = snapshot.val() === true;

            if (isClosed) {

                stopRoomListeners();

                currentRoomId = null;

                currentInviteCode = null;

                messagesList.innerHTML = "";

                inviteCodeInput.value = "";

                dashboardMessage.textContent =
                    "This room has been closed.";

                showPage("dashboard");

                alert("This room has been closed.");

            }

        },

        (error) => {

            console.error("Room status listener:", error);

            chatMessage.textContent =
                "Could not check room status.";

        }
    );

}


// =====================================
// RENDER MESSAGES
// =====================================

function renderMessages(messages) {

    messagesList.innerHTML = "";

    const entries = Object.entries(messages)
        .sort((a, b) => {

            return (a[1].createdAt || 0) -
                   (b[1].createdAt || 0);

        });

    emptyChat.hidden = entries.length > 0;

    entries.forEach(([id, data]) => {

        const isOwnMessage =
            data.uid === currentUser.uid;

        const row = document.createElement("div");

        row.className = isOwnMessage
            ? "message-row own"
            : "message-row other";

        const sender = document.createElement("span");

        sender.className = "message-sender";

        sender.textContent = isOwnMessage
            ? "You"
            : (data.senderName || "Member");

        const bubble = document.createElement("div");

        bubble.className = "message-bubble";

        bubble.textContent = data.text || "";

        const time = document.createElement("span");

        time.className = "message-time";

        time.textContent = data.createdAt
            ? new Date(data.createdAt).toLocaleTimeString(
                [],
                {
                    hour: "2-digit",
                    minute: "2-digit"
                }
            )
            : "";

        row.append(sender, bubble, time);

        messagesList.appendChild(row);

    });

    messagesContainer.scrollTop =
        messagesContainer.scrollHeight;

}


// =====================================
// SEND MESSAGE
// =====================================

messageForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    if (!currentUser || !currentRoomId) return;

    const text = messageInput.value.trim();

    if (!text) return;

    if (text.length > 2000) {

        chatMessage.textContent =
            "Message is too long.";

        return;

    }

    sendMessageBtn.disabled = true;

    try {

        const messageRef = push(
            ref(
                database,
                `rooms/${currentRoomId}/messages`
            )
        );

        await set(messageRef, {

            uid: currentUser.uid,

            senderName:
                currentUser.displayName || "User",

            text: text,

            createdAt: Date.now()

        });

        messageInput.value = "";

        chatMessage.textContent = "";

        messageInput.focus();

    } catch (error) {

        console.error("Message error:", error);

        chatMessage.textContent =
            "Message could not be sent. Please try again.";

    } finally {

        sendMessageBtn.disabled = false;

    }

});


// =====================================
// COPY INVITATION CODE
// =====================================

copyInviteBtn.addEventListener("click", async () => {

    if (!currentInviteCode) return;

    try {

        await navigator.clipboard.writeText(
            currentInviteCode
        );

        chatMessage.textContent =
            "Invitation code copied!";

    } catch (error) {

        console.error("Clipboard error:", error);

        chatMessage.textContent =
            "Could not copy the invitation code.";

    }

});


// =====================================
// STOP ROOM LISTENERS
// =====================================

function stopRoomListeners() {

    if (unsubscribeMessages) {

        unsubscribeMessages();

        unsubscribeMessages = null;

    }

    if (unsubscribeMembers) {

        unsubscribeMembers();

        unsubscribeMembers = null;

    }

    if (unsubscribeClosed) {

        unsubscribeClosed();

        unsubscribeClosed = null;

    }

}


// =====================================
// LEAVE ROOM
// =====================================

leaveRoomBtn.addEventListener("click", () => {

    stopRoomListeners();

    currentRoomId = null;

    currentInviteCode = null;

    messagesList.innerHTML = "";

    inviteCodeInput.value = "";

    dashboardMessage.textContent =
        "You left the conversation.";

    showPage("dashboard");

});
// =====================================
// CLOSE ROOM PERMANENTLY
// =====================================

closeRoomBtn.addEventListener("click", async () => {

    if (!currentUser || !currentRoomId) return;

    const confirmed = confirm(
        "Are you sure you want to close this room permanently? This action cannot be undone."
    );

    if (!confirmed) return;

    closeRoomBtn.disabled = true;

    chatMessage.textContent = "Closing room...";

    try {

        const roomInfoSnapshot = await get(
            ref(database, `rooms/${currentRoomId}/info`)
        );

        if (!roomInfoSnapshot.exists()) {
            throw new Error("Room information not found.");
        }

        const roomInfo = roomInfoSnapshot.val();

        if (roomInfo.createdBy !== currentUser.uid) {
            throw new Error("Only the room owner can close this room.");
        }

        await set(
            ref(database, `rooms/${currentRoomId}/closed`),
            true
        );

        stopRoomListeners();

        currentRoomId = null;
        currentInviteCode = null;

        messagesList.innerHTML = "";
        inviteCodeInput.value = "";

        dashboardMessage.textContent =
            "Your room has been permanently closed.";

        showPage("dashboard");

        alert("Room closed successfully.");

    } catch (error) {

        console.error("Close room error:", error);

        chatMessage.textContent =
            error.message || "Could not close the room.";

    } finally {

        closeRoomBtn.disabled = false;

    }

});

// =====================================
// SIGN OUT
// =====================================

logoutBtn.addEventListener("click", async () => {

    try {

        stopRoomListeners();

        currentRoomId = null;

        currentInviteCode = null;

        await signOut(auth);

    } catch (error) {

        console.error("Sign out error:", error);

        dashboardMessage.textContent =
            "Could not sign out.";

    }

});
