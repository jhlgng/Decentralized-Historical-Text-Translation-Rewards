import { describe, it, expect, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

interface Submission {
  textId: number;
  translator: string;
  translationHash: Buffer;
  content: string;
  notes: string;
  timestamp: number;
  version: number;
  status: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_TEXT_ID = 101;
const ERR_INVALID_HASH = 102;
const ERR_INVALID_CONTENT = 103;
const ERR_INVALID_NOTES = 104;
const ERR_SUBMISSION_EXISTS = 105;
const ERR_INVALID_SUBMISSION_ID = 110;
const ERR_AUTHORITY_NOT_VERIFIED = 109;

class TranslationSubmissionMock {
  state: {
    nextSubmissionId: number;
    maxSubmissions: number;
    authorityContract: string | null;
    submissions: Map<number, Submission>;
    submissionsByText: Map<string, { submissionId: number }>;
    submissionVersions: Map<string, { latestVersion: number }>;
  } = {
    nextSubmissionId: 0,
    maxSubmissions: 10000,
    authorityContract: null,
    submissions: new Map(),
    submissionsByText: new Map(),
    submissionVersions: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";

  reset() {
    this.state = {
      nextSubmissionId: 0,
      maxSubmissions: 10000,
      authorityContract: null,
      submissions: new Map(),
      submissionsByText: new Map(),
      submissionVersions: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: false };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  submitTranslation(textId: number, translationHash: Buffer, content: string, notes: string): Result<number> {
    if (this.state.nextSubmissionId >= this.state.maxSubmissions) return { ok: false, value: ERR_INVALID_SUBMISSION_ID };
    if (textId <= 0) return { ok: false, value: ERR_INVALID_TEXT_ID };
    if (translationHash.length === 0) return { ok: false, value: ERR_INVALID_HASH };
    if (content.length === 0 || content.length > 1000) return { ok: false, value: ERR_INVALID_CONTENT };
    if (notes.length > 500) return { ok: false, value: ERR_INVALID_NOTES };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    const key = `${textId}-${this.caller}`;
    if (this.state.submissionsByText.has(key)) return { ok: false, value: ERR_SUBMISSION_EXISTS };

    const submissionId = this.state.nextSubmissionId;
    const version = (this.state.submissionVersions.get(key)?.latestVersion || 0) + 1;
    const submission: Submission = {
      textId,
      translator: this.caller,
      translationHash,
      content,
      notes,
      timestamp: this.blockHeight,
      version,
      status: "pending",
    };
    this.state.submissions.set(submissionId, submission);
    this.state.submissionsByText.set(key, { submissionId });
    this.state.submissionVersions.set(key, { latestVersion: version });
    this.state.nextSubmissionId++;
    return { ok: true, value: submissionId };
  }

  updateTranslation(submissionId: number, translationHash: Buffer, content: string, notes: string): Result<boolean> {
    const submission = this.state.submissions.get(submissionId);
    if (!submission) return { ok: false, value: false };
    if (submission.translator !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (translationHash.length === 0) return { ok: false, value: ERR_INVALID_HASH };
    if (content.length === 0 || content.length > 1000) return { ok: false, value: ERR_INVALID_CONTENT };
    if (notes.length > 500) return { ok: false, value: ERR_INVALID_NOTES };

    const key = `${submission.textId}-${this.caller}`;
    const version = (this.state.submissionVersions.get(key)?.latestVersion || 0) + 1;
    const updated: Submission = {
      ...submission,
      translationHash,
      content,
      notes,
      timestamp: this.blockHeight,
      version,
      status: "pending",
    };
    this.state.submissions.set(submissionId, updated);
    this.state.submissionVersions.set(key, { latestVersion: version });
    return { ok: true, value: true };
  }

  getSubmission(submissionId: number): Submission | null {
    return this.state.submissions.get(submissionId) || null;
  }

  getSubmissionByText(textId: number, translator: string): { submissionId: number } | null {
    return this.state.submissionsByText.get(`${textId}-${translator}`) || null;
  }

  getLatestVersion(textId: number, translator: string): number {
    return this.state.submissionVersions.get(`${textId}-${translator}`)?.latestVersion || 0;
  }

  getSubmissionCount(): Result<number> {
    return { ok: true, value: this.state.nextSubmissionId };
  }
}

describe("TranslationSubmission", () => {
  let contract: TranslationSubmissionMock;

  beforeEach(() => {
    contract = new TranslationSubmissionMock();
    contract.reset();
  });

  it("submits translation successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.from("a".repeat(32));
    const result = contract.submitTranslation(1, hash, "Translated text", "Source: Ancient manuscript");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const submission = contract.getSubmission(0);
    expect(submission?.textId).toBe(1);
    expect(submission?.translator).toBe("ST1TEST");
    expect(submission?.content).toBe("Translated text");
    expect(submission?.notes).toBe("Source: Ancient manuscript");
    expect(submission?.version).toBe(1);
    expect(submission?.status).toBe("pending");
  });

  it("rejects submission with invalid text ID", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.from("a".repeat(32));
    const result = contract.submitTranslation(0, hash, "Translated text", "Notes");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_TEXT_ID);
  });

  it("rejects submission with empty hash", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(0);
    const result = contract.submitTranslation(1, hash, "Translated text", "Notes");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_HASH);
  });

  it("rejects submission with invalid content", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.from("a".repeat(32));
    const result = contract.submitTranslation(1, hash, "", "Notes");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_CONTENT);
  });

  it("rejects duplicate submission for same text and translator", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.from("a".repeat(32));
    contract.submitTranslation(1, hash, "Translated text", "Notes");
    const result = contract.submitTranslation(1, hash, "Another translation", "More notes");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_SUBMISSION_EXISTS);
  });

  it("updates translation successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.from("a".repeat(32));
    contract.submitTranslation(1, hash, "Translated text", "Notes");
    const newHash = Buffer.from("b".repeat(32));
    const result = contract.updateTranslation(0, newHash, "Updated text", "Updated notes");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const submission = contract.getSubmission(0);
    expect(submission?.content).toBe("Updated text");
    expect(submission?.notes).toBe("Updated notes");
    expect(submission?.version).toBe(2);
  });

  it("rejects update by non-translator", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.from("a".repeat(32));
    contract.submitTranslation(1, hash, "Translated text", "Notes");
    contract.caller = "ST3FAKE";
    const newHash = Buffer.from("b".repeat(32));
    const result = contract.updateTranslation(0, newHash, "Updated text", "Updated notes");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("returns correct submission count", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.from("a".repeat(32));
    contract.submitTranslation(1, hash, "Text1", "Notes1");
    contract.submitTranslation(2, hash, "Text2", "Notes2");
    const result = contract.getSubmissionCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });
});