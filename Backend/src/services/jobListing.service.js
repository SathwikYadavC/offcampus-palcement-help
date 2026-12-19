const JobListingModel = require('../models/jobListing.model');

function compareSemver(a, b) {
    const parse = (v) => String(v || '0.0.0').split('.').map((n) => Number.parseInt(n, 10) || 0);
    const [a1, a2, a3] = parse(a);
    const [b1, b2, b3] = parse(b);
    if (a1 !== b1) return a1 - b1;
    if (a2 !== b2) return a2 - b2;
    return a3 - b3;
}

/**
 * Idempotently upserts normalized job listings by `fingerprint`.
 * On conflict:
 * - Preserves `metadata.discoveredAt` from the first discovery.
 * - Updates mutable fields (description, skills, salary, applyUrl, postedAt, extractionConfidence).
 * - Preserves `metadata.parserVersion` if the incoming version is older.
 */
async function upsertJobListings(listings, { jobListingModel = JobListingModel } = {}) {
    if (!Array.isArray(listings) || listings.length === 0) {
        return { persisted: 0, inserted: 0, updated: 0 };
    }

    let inserted = 0;
    let updated = 0;

    for (const listing of listings) {
        const existing = await jobListingModel.findOne({ fingerprint: listing.fingerprint });

        if (!existing) {
            await jobListingModel.create(listing);
            inserted += 1;
            continue;
        }

        const existingVersion = existing.metadata?.parserVersion;
        const incomingVersion = listing.metadata?.parserVersion;
        const nextParserVersion = compareSemver(incomingVersion, existingVersion) >= 0
            ? incomingVersion
            : existingVersion;

        existing.source = listing.source;
        existing.externalId = listing.externalId;
        existing.company = listing.company;
        existing.role = listing.role;
        existing.location = listing.location;
        existing.employmentType = listing.employmentType;
        existing.experienceLevel = listing.experienceLevel;
        existing.description = listing.description;
        existing.skills = listing.skills;
        existing.postedAt = listing.postedAt;
        existing.applyUrl = listing.applyUrl;
        existing.sourceUrl = listing.sourceUrl;
        existing.salary = listing.salary;
        existing.extractionConfidence = listing.extractionConfidence;
        existing.metadata = {
            discoveredAt: existing.metadata?.discoveredAt || listing.metadata.discoveredAt,
            parserVersion: nextParserVersion
        };

        await existing.save();
        updated += 1;
    }

    return {
        persisted: inserted + updated,
        inserted,
        updated
    };
}

/**
 * Queries persisted job listings with optional filters and pagination.
 */
async function listJobs(
    { company, remote, experienceLevel } = {},
    { page = 1, limit = 20 } = {},
    { jobListingModel = JobListingModel } = {}
) {
    const query = {};
    if (company && typeof company === 'string' && company.trim()) {
        query['company.name'] = { $regex: company.trim(), $options: 'i' };
    }
    if (remote !== undefined && remote !== '') {
        query['location.remote'] = remote === true || remote === 'true';
    }
    if (experienceLevel && typeof experienceLevel === 'string' && experienceLevel.trim()) {
        query.experienceLevel = experienceLevel.trim();
    }

    const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
    const skip = (safePage - 1) * safeLimit;

    const [items, total] = await Promise.all([
        jobListingModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(safeLimit),
        jobListingModel.countDocuments(query)
    ]);

    return {
        jobs: items,
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.ceil(total / safeLimit)
        }
    };
}

async function getJobById(id, { jobListingModel = JobListingModel } = {}) {
    return jobListingModel.findById(id);
}

module.exports = {
    upsertJobListings,
    listJobs,
    getJobById,
    compareSemver
};
