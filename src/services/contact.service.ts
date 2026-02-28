import prisma from "../config/database";

/**
 * Main function that handles identity reconciliation.
 *
 * The logic works as follows:
 * 1. Find all existing contacts that match the given email OR phoneNumber.
 * 2. If no matches found -> create a new primary contact.
 * 3. If matches found -> figure out the primary contact and link everything.
 * 4. If the request links two separate primary contacts -> merge them
 *    (older one stays primary, newer one becomes secondary).
 * 5. If the request has new info not in any existing contact -> create a
 *    secondary contact linked to the primary.
 * 6. Return the consolidated contact response.
 */
export async function identifyContact(email: string | null, phoneNumber: string | null) {
  // Step 1: Find all contacts matching the email or phone
  const matchingContacts = await findMatchingContacts(email, phoneNumber);

  // Step 2: No matches found - create a brand new primary contact
  if (matchingContacts.length === 0) {
    const newContact = await prisma.contact.create({
      data: {
        email,
        phoneNumber,
        linkPrecedence: "primary",
      },
    });
    return formatResponse(newContact.id, [newContact]);
  }

  // Step 3: Collect all primary contact IDs involved
  // Each matching contact either IS a primary or points to one via linkedId
  const primaryIds = new Set<number>();
  for (const contact of matchingContacts) {
    if (contact.linkPrecedence === "primary") {
      primaryIds.add(contact.id);
    } else if (contact.linkedId) {
      primaryIds.add(contact.linkedId);
    }
  }

  // Step 4: If two different primaries are linked by this request, merge them
  if (primaryIds.size > 1) {
    await mergePrimaryContacts(primaryIds);
  }

  // After any potential merge, re-fetch the full cluster to get the latest state
  const allRelatedContacts = await fetchFullCluster(primaryIds);

  // Find THE primary contact (the oldest one)
  const primaryContact = allRelatedContacts.find((c) => c.linkPrecedence === "primary");
  if (!primaryContact) {
    throw new Error("No primary contact found - this should never happen");
  }

  // Step 5: Check if we need to create a new secondary contact
  // We create one only if the request brings new information
  const needsNewSecondary = shouldCreateSecondary(allRelatedContacts, email, phoneNumber);

  if (needsNewSecondary) {
    const newSecondary = await prisma.contact.create({
      data: {
        email,
        phoneNumber,
        linkedId: primaryContact.id,
        linkPrecedence: "secondary",
      },
    });
    allRelatedContacts.push(newSecondary);
  }

  // Step 6: Build and return the response
  return formatResponse(primaryContact.id, allRelatedContacts);
}

/**
 * Find all contacts that match the given email or phoneNumber.
 * Uses OR logic - a contact matches if it shares email OR phone.
 */
async function findMatchingContacts(email: string | null, phoneNumber: string | null) {
  const conditions = [];

  if (email) {
    conditions.push({ email });
  }
  if (phoneNumber) {
    conditions.push({ phoneNumber });
  }

  if (conditions.length === 0) return [];

  return prisma.contact.findMany({
    where: {
      OR: conditions,
    },
    orderBy: { createdAt: "asc" },
  });
}

/**
 * When a request links two separate primary contacts, the older one
 * stays as primary and the newer one (along with its secondaries)
 * gets re-linked to the older primary.
 */
async function mergePrimaryContacts(primaryIds: Set<number>) {
  // Fetch all the primary contacts to determine which is oldest
  const primaries = await prisma.contact.findMany({
    where: {
      id: { in: Array.from(primaryIds) },
      linkPrecedence: "primary",
    },
    orderBy: { createdAt: "asc" },
  });

  if (primaries.length <= 1) return;

  // The oldest primary stays as the true primary
  const truePrimary = primaries[0];
  const toConvert = primaries.slice(1);

  for (const contact of toConvert) {
    // Turn this primary into a secondary
    await prisma.contact.update({
      where: { id: contact.id },
      data: {
        linkedId: truePrimary.id,
        linkPrecedence: "secondary",
      },
    });

    // Re-link all its existing secondaries to the true primary
    await prisma.contact.updateMany({
      where: { linkedId: contact.id },
      data: { linkedId: truePrimary.id },
    });
  }
}

/**
 * Fetch the complete cluster of contacts for the given primary IDs.
 * After merging, all contacts should point to a single primary.
 */
async function fetchFullCluster(primaryIds: Set<number>) {
  const ids = Array.from(primaryIds);

  return prisma.contact.findMany({
    where: {
      OR: [
        { id: { in: ids } },
        { linkedId: { in: ids } },
      ],
    },
    orderBy: { createdAt: "asc" },
  });
}

/**
 * Decide if we need to create a new secondary contact.
 * We create one when the incoming request has information (email or phone)
 * that doesn't already exist in any contact in the cluster.
 */
function shouldCreateSecondary(
  contacts: { email: string | null; phoneNumber: string | null }[],
  email: string | null,
  phoneNumber: string | null
): boolean {
  // If both email and phone are null, nothing new to add
  if (!email && !phoneNumber) return false;

  const existingEmails = new Set(contacts.map((c) => c.email).filter(Boolean));
  const existingPhones = new Set(contacts.map((c) => c.phoneNumber).filter(Boolean));

  const emailIsNew = email && !existingEmails.has(email);
  const phoneIsNew = phoneNumber && !existingPhones.has(phoneNumber);

  // If either piece of info is new, create a secondary
  if (emailIsNew || phoneIsNew) return true;

  // Also check if this exact combination doesn't exist
  // (both email and phone together in a single row)
  // This prevents duplicate entries
  const exactMatch = contacts.some(
    (c) =>
      (email ? c.email === email : c.email === null) &&
      (phoneNumber ? c.phoneNumber === phoneNumber : c.phoneNumber === null)
  );

  return false;
}

/**
 * Format the final response.
 * Primary contact's email and phone come first in the arrays.
 */
function formatResponse(
  primaryId: number,
  contacts: {
    id: number;
    email: string | null;
    phoneNumber: string | null;
    linkPrecedence: string;
  }[]
) {
  const primaryContact = contacts.find((c) => c.id === primaryId);

  // Collect unique emails with primary's email first
  const emails: string[] = [];
  if (primaryContact?.email) emails.push(primaryContact.email);
  for (const c of contacts) {
    if (c.email && !emails.includes(c.email)) {
      emails.push(c.email);
    }
  }

  // Collect unique phone numbers with primary's phone first
  const phoneNumbers: string[] = [];
  if (primaryContact?.phoneNumber) phoneNumbers.push(primaryContact.phoneNumber);
  for (const c of contacts) {
    if (c.phoneNumber && !phoneNumbers.includes(c.phoneNumber)) {
      phoneNumbers.push(c.phoneNumber);
    }
  }

  // Collect all secondary contact IDs
  const secondaryContactIds = contacts
    .filter((c) => c.linkPrecedence === "secondary")
    .map((c) => c.id);

  return {
    contact: {
      primaryContatctId: primaryId,
      emails,
      phoneNumbers,
      secondaryContactIds,
    },
  };
}
