export type PropertyStatus = "draft" | "active" | "inactive" | "archived";
export type Property = {
  id: string;
  organisation_id: string;
  name: string;
  code: string;
  property_type: string;
  status: PropertyStatus;
  city: string;
  state: string;
  country: string;
  created_at: string;
  units?: { count: number }[];
};

export type DashboardStats = {
  totalProperties: number;
  activeProperties: number;
  totalUnits: number;
  activeUnits: number;
  staffMembers: number;
};
